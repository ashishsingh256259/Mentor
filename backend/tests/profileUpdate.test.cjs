const test=require("node:test"),assert=require("node:assert/strict");
const {profileUpdate}=require("../profileUpdate");
test("progress patch preserves unrelated fields",()=>assert.deepEqual(profileUpdate({xp:23,quizScores:{q1:88}}),{"preferences.xp":23,"preferences.quizScores":{q1:88}}));
test("identity and payment fields are not accepted",()=>assert.deepEqual(profileUpdate({email:"other",uid:"other",role:"admin",planType:"pro",firebaseUid:"other"}),{}));
test("Mongo path injection denied",()=>assert.throws(()=>profileUpdate({quizScores:{"a.b":99}})));
test("nested prototype keys denied",()=>assert.throws(()=>profileUpdate(JSON.parse('{"skills":{"__proto__":{"x":true}}}'))));
test("omitted patch does not reset progress",()=>assert.deepEqual(profileUpdate(undefined),{}));
test("invalid non-object patch denied",()=>assert.throws(()=>profileUpdate([])));
