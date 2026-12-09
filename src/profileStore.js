// Per-account learning progress; never use this cache to authenticate a user.
export const PROFILE_FIELDS = ["name","eduLevel","targetRole","motivation","timeCommit","experienceLevel","skills","roadmap","mentors","xp","streak","lastActiveDate","skillBadges","quizScores","projectScores","dailyChallengeCompleted","completedChallenges","manualTasks"];
export function profilePatch(before={},after={}){
 const patch={};for(const k of PROFILE_FIELDS)if(after[k]!==undefined&&JSON.stringify(before[k])!==JSON.stringify(after[k]))patch[k]=after[k];return patch;
}
export function readJSON(key,fallback=null){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
export function writeJSON(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
export const profileKey=uid=>"forge_profile_v2:"+uid;
export const industryKey=uid=>"forge_industry_v2:"+uid;
export function readProfile(account){
 const saved=readJSON(profileKey(account.uid));
 if(saved?.profile?.email===account.email&&saved.pending&&typeof saved.pending==="object")return saved;
 // Import only the legacy cache matching the authenticated email.
 const legacy=readJSON("forge_user_profile");
 if(legacy?.email===account.email&&legacy?.targetRole?.id)return {profile:legacy,pending:{},legacy:true};
 return null;
}
export function serverProfile(record,account){
 return {...(record.preferences||{}),name:record.name||account.displayName||account.email?.split("@")[0]||"Student",email:account.email,uid:account.uid};
}
export function completeProfile(profile){return Boolean(profile?.targetRole?.id);}
export async function bounded(promise,ms=8000){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("Request timed out")),ms);})]);}finally{clearTimeout(timer);}
}
