import {beforeEach,expect,it,vi} from 'vitest';
import {loadWardrobe,loadOutfits,loadSettings,saveSettings,saveWardrobe,setActiveProfileId} from '@/lib/store';
import {damagedStorageKeys,assertStorageHealthy} from '@/lib/storageIntegrity';
import {safeSetItem} from '@/lib/storageGuard';
vi.mock('@/lib/supabase',()=>({sb:{auth:{getSession:vi.fn()},rpc:vi.fn()},TABLES:{}}));
import {getWardrobe} from '@/lib/storage';
beforeEach(()=>{localStorage.clear();damagedStorageKeys();saveSettings({activeProfileId:'integrity-test',priceVisible:true});});
it('preserves corrupt JSON verbatim and blocks accidental empty-list writes or sync',async()=>{
 const raw='[{"id":"never discard this';localStorage.setItem('sk_wardrobe_integrity-test',raw);
 expect(loadWardrobe()).toEqual([]);expect(damagedStorageKeys()).toContain('sk_wardrobe_integrity-test');
 expect(saveWardrobe([])).toBe(false);expect(safeSetItem('sk_pending_wardrobe_integrity-test','[]')).toBe(false);
 expect(()=>assertStorageHealthy()).toThrow(/暂停/);await expect(getWardrobe()).rejects.toThrow(/暂停/);
 expect(localStorage.getItem('sk_wardrobe_integrity-test')).toBe(raw);
});
it.each(['null','{}','[null]','[{"date":"2026-12-02","items":null}]'])('handles malformed list structure without a persistent crash: %s',raw=>{
 localStorage.setItem('sk_outfits_integrity-test',raw);expect(loadOutfits()).toEqual([]);expect(localStorage.getItem('sk_outfits_integrity-test')).toBe(raw);expect(damagedStorageKeys().length).toBe(1);
});
it('does not overwrite a damaged active-account setting with a guest fallback',()=>{
 localStorage.setItem('sk_settings','null');expect(loadSettings().activeProfileId).toBe('integrity-test');saveSettings({activeProfileId:'default',priceVisible:true});expect(localStorage.getItem('sk_settings')).toBe('null');
});
it('returns the last readable value for display while preserving damaged originals',()=>{
 localStorage.setItem('sk_outfits_integrity-test','[{"date":"2026-12-02","items":[]}]');const good=loadOutfits();localStorage.setItem('sk_outfits_integrity-test','broken');expect(loadOutfits()).toEqual(good);expect(localStorage.getItem('sk_outfits_integrity-test')).toBe('broken');
});

it("allows a safe logout and another healthy account while retaining corrupt originals",()=>{
 setActiveProfileId("account-a");localStorage.setItem("sk_wardrobe_account-a","corrupt original A");loadWardrobe();
 setActiveProfileId("default");expect(loadSettings().activeProfileId).toBe("default");expect(damagedStorageKeys()).toEqual([]);expect(saveWardrobe([])).toBe(true);
 setActiveProfileId("account-a");expect(damagedStorageKeys()).toContain("sk_wardrobe_account-a");expect(saveWardrobe([])).toBe(false);expect(localStorage.getItem("sk_wardrobe_account-a")).toBe("corrupt original A");
});
it("a damaged settings file cannot keep the previous account visible after logout",()=>{
 setActiveProfileId("account-a");localStorage.setItem("sk_settings","broken settings");loadSettings();setActiveProfileId("default");expect(loadSettings().activeProfileId).toBe("default");expect(localStorage.getItem("sk_settings")).toBe("broken settings");
});
it.each(['sk_pending_wardrobe_', 'sk_deleted_ids_'])('preserves unread queue metadata before the first wardrobe write: %s',prefix=>{
 const key=prefix+'integrity-test',raw='unread damaged queue';localStorage.setItem(key,raw);
 expect(saveWardrobe([])).toBe(false);
 expect(localStorage.getItem(key)).toBe(raw);
 expect(localStorage.getItem('sk_wardrobe_integrity-test')).toBeNull();
 expect(damagedStorageKeys()).toContain(key);
});
