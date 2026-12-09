import {profilePatch,readProfile,profileKey,completeProfile,serverProfile,bounded} from "./profileStore";
beforeEach(()=>localStorage.clear());
test("progress cache is account scoped",()=>{localStorage.setItem(profileKey("a"),JSON.stringify({profile:{email:"a@example.test",xp:40,targetRole:{id:"ai"}},pending:{xp:40}}));expect(readProfile({uid:"a",email:"a@example.test"}).profile.xp).toBe(40);expect(readProfile({uid:"b",email:"b@example.test"})).toBeNull();});
test("malformed and mismatched cache ignored",()=>{localStorage.setItem(profileKey("a"),"{");expect(readProfile({uid:"a",email:"a@example.test"})).toBeNull();localStorage.setItem("forge_user_profile",JSON.stringify({email:"b@example.test",targetRole:{id:"ai"}}));expect(readProfile({uid:"a",email:"a@example.test"})).toBeNull();});
test("patch only changed learning fields",()=>{expect(profilePatch({xp:10,streak:1},{xp:30,streak:1,role:"admin",planType:"pro"})).toEqual({xp:30});});
test("server identity wins over preferences",()=>{expect(serverProfile({name:"Student",preferences:{email:"other",uid:"other",xp:10}},{uid:"a",email:"a@example.test"})).toMatchObject({email:"a@example.test",uid:"a",xp:10});});
test("onboarding requires career role",()=>{expect(completeProfile({})).toBe(false);expect(completeProfile({targetRole:{id:"ai"}})).toBe(true);});
test("bounded request rejects stalled promise",async()=>{await expect(bounded(new Promise(()=>{}),5)).rejects.toThrow("timed out");});
