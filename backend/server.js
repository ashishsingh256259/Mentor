

process.on("uncaughtException", (err) => {
  console.log("ERROR:", err);
});

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");

const Razorpay = require("razorpay");
const crypto = require("crypto");

const app = express();

const mongoose = require("mongoose");

mongoose.set('bufferCommands', false);
mongoose.connect(process.env.MONGO_URI, {serverSelectionTimeoutMS:8000})
  .then(() => console.log("MongoDB Connected ✅"))
  .catch(err => console.log("Mongo Error ❌", err));

const User = require("./models/User");
const requireFirebase = require("./middleware/requireFirebase");
const ProOrder = require("./models/ProOrder");
const AIUsage = require("./models/AIUsage");
const { PRO_PRICE, DAY, validSignature, validPayment, dailyLimit, dayKey } = require("./billing");

app.use(cors());
app.use(express.json({ limit: "64kb" }));

// Initialize Razorpay instance
const razorpay = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
}) : null;

// TEST ROUTE
app.get("/", (req, res) => {
  res.send("Backend working ✅");
});

// UID-bound profiles. Legacy email records are linked only after Firebase verification.
const { profileUpdate } = require("./profileUpdate");
async function ensureProfile(identity, name, photo) {
  let user=await User.findOne({firebaseUid:identity.uid});
  if(user)return user;
  const email=identity.email;
  user=await User.findOneAndUpdate({email,firebaseUid:{$exists:false}},{$set:{firebaseUid:identity.uid}},{new:true});
  if(user)return user;
  try{
    return await User.create({firebaseUid:identity.uid,email,name:String(name||email.split("@")[0]).slice(0,120),photo:typeof photo==="string"?photo.slice(0,2048):"",role:"student",onboardingCompleted:false,preferences:{}});
  }catch(error){
    if(error.code===11000){
      user=await User.findOne({firebaseUid:identity.uid});
      if(user)return user;
      const conflict=new Error("Profile identity conflict");conflict.status=409;throw conflict;
    }
    throw error;
  }
}
app.post(["/api/save-user","/api/profile/sync"],requireFirebase,async(req,res)=>{
  if(mongoose.connection.readyState!==1)return res.status(503).json({success:false,error:"Profile database unavailable. Retry shortly."});
  try{
    const {name,photo,onboardingCompleted,preferences}=req.body||{};
    let set;
    try{set=profileUpdate(preferences);}catch{return res.status(400).json({success:false,error:"Invalid profile preferences"});}
    if(onboardingCompleted===true)set.onboardingCompleted=true;
    const current=await ensureProfile(req.identity,name,photo);
    if(current.preferences===null)await User.updateOne({_id:current._id,preferences:null},{$set:{preferences:{}}});
    // Patch only explicitly supplied fields; never replace the entire preferences document.
    const user=Object.keys(set).length?await User.findOneAndUpdate({_id:current._id,firebaseUid:req.identity.uid},{$set:set},{new:true}):current;
    return res.json({success:true,user});
  }catch(error){
    console.error("Profile operation failed:",error.name);
    return res.status(error.status||503).json({success:false,error:error.status===409?"Profile identity conflict. Contact support.":"Unable to sync profile. Retry shortly."});
  }
});

// Pro access is derived only from captured, verified orders belonging to this Firebase UID.
async function proActive(uid) {
  return !!await ProOrder.exists({ uid, expiresAt: { $gt: new Date() }, paymentId: { $exists: true } });
}
app.get("/api/plan", requireFirebase, async (req, res) => {
  res.json({ plan: await proActive(req.identity.uid) ? "pro" : "free" });
});
// Mentor catalogue is currently a demo, so never collect money for unverified sessions.
app.post(["/api/create-order", "/api/verify-payment", "/api/payment/create-order", "/api/payment/verify"], (req, res) => res.status(503).json({ error: "Mentor booking payments are not available in this demo" }));
app.post("/api/pro/order", requireFirebase, async (req, res) => {
  if (process.env.ENABLE_PRO_CHECKOUT !== "true" || !razorpay) return res.status(503).json({ error: "Pro checkout is not enabled" });
  if (await proActive(req.identity.uid)) return res.status(409).json({ error: "Your Pro access is already active" });
  const order = await razorpay.orders.create({ amount: PRO_PRICE, currency: "INR", receipt: crypto.randomUUID() });
  await ProOrder.create({ orderId: order.id, uid: req.identity.uid, amount: PRO_PRICE });
  res.json({ id: order.id, amount: PRO_PRICE, currency: "INR", key: process.env.RAZORPAY_KEY_ID });
});
app.post("/api/pro/verify", requireFirebase, async (req, res) => {
  if (!razorpay) return res.status(503).json({ error: "Payment verification unavailable" });
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (!validSignature(orderId, paymentId, signature, process.env.RAZORPAY_KEY_SECRET)) return res.status(400).json({ error: "Invalid payment signature" });
  const order = await ProOrder.findOne({ orderId, uid: req.identity.uid });
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.paymentId) return res.status(order.paymentId === paymentId ? 200 : 409).json({ success: order.paymentId === paymentId, plan: await proActive(req.identity.uid) ? "pro" : "free" });
  const payment = await razorpay.payments.fetch(paymentId);
  if (!validPayment(payment, order)) return res.status(409).json({ error: "Payment is not captured for the required amount" });
  const paidAt = Number(payment.created_at) * 1000;
  if (!Number.isFinite(paidAt) || paidAt <= 0 || paidAt > Date.now()) return res.status(409).json({ error: "Invalid payment date" });
  const expiresAt = new Date(paidAt + 30 * DAY);
  await ProOrder.updateOne({ _id: order._id, paymentId: { $exists: false } }, { $set: { paymentId, expiresAt } });
  res.json({ success: true, plan: await proActive(req.identity.uid) ? "pro" : "free" });
});

// MAIN CHAT ROUTE
app.post("/api/chat", requireFirebase, async (req, res) => {
  try {
    const userMessage = Array.isArray(req.body?.messages) ? req.body.messages.at(-1)?.content : null;
    if (typeof userMessage !== "string" || !userMessage.trim() || userMessage.length > 8000) {
      return res.status(400).json({ error: "A message of 1–8000 characters is required" });
    }
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(503).json({ error: "AI service is not configured" });
    }
    const uid = req.identity.uid;
    const limit = dailyLimit(await proActive(uid));
    const key = dayKey(uid);
    await AIUsage.updateOne({ _id: key }, { $setOnInsert: { count: 0, expiresAt: new Date(Date.now() + 2 * DAY) } }, { upsert: true });
    const reserved = await AIUsage.updateOne({ _id: key, count: { $lt: limit } }, { $inc: { count: 1 } });
    if (!reserved.modifiedCount) return res.status(429).json({ error: "Daily AI limit reached. Try again tomorrow (UTC)." });
    const userProfile = req.body?.userProfile || {};

    const response = await axios.post(
      "https://api.anthropic.com/v1/messages",
      {
        model: "claude-sonnet-4-6",
        max_tokens: 250,
        messages: [
          {
            role: "user",
            content: `
User Profile:
Name: ${userProfile.name}
Field: ${userProfile.field}
Career: ${userProfile.career}

User Question:
${userMessage}
`
          }
        ]
      },
      {
        timeout: 30000,
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01"
        }
      }
    );

    res.json({
      reply: response.data.content.find(item => item.type === "text")?.text || "No text response received. Please try again."
    });

  } catch (err) {
    console.error("AI request failed", { status: err.response?.status, code: err.code });
    res.status(err.code === "ECONNABORTED" ? 504 : 502).json({
      error: "AI service temporarily unavailable. Please try again."
    });
  }
});
app.use((err, req, res, next) => {
  console.error("Request failed", { code: err.code, status: err.status });
  if (res.headersSent) return next(err);
  res.status(err.status === 413 ? 413 : err.status === 400 ? 400 : 503).json({ error: "Request could not be completed" });
});
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log("Server running on port " + PORT);
});