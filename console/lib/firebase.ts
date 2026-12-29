import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";

// Firebase web config is public by design — it contains no secrets.
// Security is enforced by database rules and by the Admin SDK on the server.
const firebaseConfig = {
  apiKey: "AIzaSyD1hqpg4w5-JdKkp7UQRaw9iTQBy7J7StI",
  authDomain: "guardian-home-78c07.firebaseapp.com",
  databaseURL:
    "https://guardian-home-78c07-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "guardian-home-78c07",
  messagingSenderId: "413673922366",
  appId: "1:413673922366:web:d4747eabd68b6e02c1166f",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app);
