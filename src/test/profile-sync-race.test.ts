import { beforeEach, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/lib/supabase", () => ({
  sb: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "account-a" } } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: backend.read }) }),
      upsert: backend.write,
    }),
  },
}));

import { loadProfileSynced, saveProfileSynced, syncProfileOnLogin } from "@/lib/profileSync";
import { loadProfiles, saveProfiles, saveSettings } from "@/lib/store";
import { setCloudSyncEnabled } from "@/lib/syncPreference";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  saveSettings({ activeProfileId: "account-a", priceVisible: true });
  saveProfiles([{ id: "account-a", name: "Original" }]);
});

it("keeps a newly saved profile when an older page-load response arrives later", async () => {
  let finishRead!: (value: unknown) => void;
  backend.read.mockImplementationOnce(() => new Promise((resolve) => { finishRead = resolve; }));
  const pendingRead = loadProfileSynced();
  await vi.waitFor(() => expect(backend.read).toHaveBeenCalledOnce());
  await saveProfileSynced({ id: "account-a", name: "Latest" });
  finishRead({ data: { user_id: "account-a", name: "Outdated" }, error: null });
  expect((await pendingRead).name).toBe("Latest");
  expect(loadProfiles().find((profile) => profile.id === "account-a")?.name).toBe("Latest");
});

it("does not let a delayed login sync overwrite a later edit", async () => {
  let finishRead!: (value: unknown) => void;
  backend.read.mockImplementationOnce(() => new Promise((resolve) => { finishRead = resolve; }));
  const loginSync = syncProfileOnLogin("account-a");
  await vi.waitFor(() => expect(backend.read).toHaveBeenCalledOnce());
  await saveProfileSynced({ id: "account-a", name: "Latest" });
  finishRead({ data: { user_id: "account-a", name: "Outdated" }, error: null });
  await loginSync;
  expect(loadProfiles().find((profile) => profile.id === "account-a")?.name).toBe("Latest");
});

it("saves locally without submitting profile data when cloud sync is disabled", async () => {
  setCloudSyncEnabled(false);
  await saveProfileSynced({ id: "account-a", name: "Local only" });
  expect(backend.write).not.toHaveBeenCalled();
  expect(loadProfiles().find((profile) => profile.id === "account-a")?.name).toBe("Local only");
});
