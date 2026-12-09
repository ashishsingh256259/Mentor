const FIELDS=new Set(["name","eduLevel","targetRole","motivation","timeCommit","experienceLevel","skills","roadmap","mentors","xp","streak","lastActiveDate","skillBadges","quizScores","projectScores","dailyChallengeCompleted","completedChallenges","manualTasks"]);
function safeValue(value,depth=0){
 if(depth>12)return false;
 if(value===null||typeof value==="boolean")return true;
 if(typeof value==="number")return Number.isFinite(value);
 if(typeof value==="string")return value.length<=20000;
 if(Array.isArray(value))return value.length<=500&&value.every(v=>safeValue(v,depth+1));
 return !!value&&typeof value==="object"&&Object.keys(value).length<=500&&Object.entries(value).every(([k,v])=>!k.includes(".")&&!k.startsWith("$")&&!["__proto__","constructor","prototype"].includes(k)&&safeValue(v,depth+1));
}
function profileUpdate(input){
 const set={};
 if(input===undefined)return set;
 if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid preferences");
 for(const [key,value] of Object.entries(input)){
  if(!FIELDS.has(key))continue;
  if(!safeValue(value))throw Error("Invalid profile field");
  set["preferences."+key]=value;
  if(key==="name"&&typeof value==="string"&&value.trim())set.name=value.trim().slice(0,120);
 }
 return set;
}
module.exports={profileUpdate};
