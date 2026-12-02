import { beforeEach, expect, it, vi } from "vitest";

const backend = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(async (_payload: Record<string,unknown>, _options?:unknown) => ({ error: null })),
}));
vi.mock("@/lib/supabase", () => ({
  sb: {
    rpc: async () => ({data:true,error:null}),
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

it("serializes profile edits so a delayed older cloud write cannot become the final value",async()=>{
 let finish!:(v:{error:null})=>void;backend.write.mockImplementationOnce(()=>new Promise(resolve=>finish=resolve));
 const first=saveProfileSynced({id:"account-a",name:"first"});await vi.waitFor(()=>expect(backend.write).toHaveBeenCalledOnce());
 const second=saveProfileSynced({id:"account-a",name:"latest"});expect(backend.write).toHaveBeenCalledOnce();finish({error:null});await Promise.all([first,second]);
 expect(backend.write.mock.calls.at(-1)?.[0].name).toBe("latest");expect(loadProfiles().find(p=>p.id==="account-a")?.name).toBe("latest");
});
it("keeps the durable profile marker if there is no space for a separate pending flag",async()=>{
 setCloudSyncEnabled(false);const original=Storage.prototype.setItem;vi.spyOn(Storage.prototype,"setItem").mockImplementation(function(key,value){if(key.startsWith("sk_profile_pending_"))throw new DOMException("quota","QuotaExceededError");original.call(this,key,value);});
 await saveProfileSynced({id:"account-a",name:"preserved-offline"});expect(loadProfiles().find(p=>p.id==="account-a")?.__pendingCloudSync).toBeTruthy();vi.restoreAllMocks();
});
