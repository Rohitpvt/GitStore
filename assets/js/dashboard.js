import {
  collection,
  query,
  where,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

export async function fetchUserSubmissions(uid) {
  const q = query(
    collection(db, "submissions"),
    where("developerUid", "==", uid)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.queueNumber || 0) - (a.queueNumber || 0));
}

export function getNextBatchCountdown(now = new Date()) {
  const slots = [7, 27, 47];
  const utcMin = now.getUTCMinutes();
  const utcSec = now.getUTCSeconds();

  // Check if we are within 2 minutes after a batch slot (:07, :27, :47) while GitHub Actions runs
  const justPassed = slots.some((m) => {
    const diffMin = (utcMin - m + 60) % 60;
    return diffMin === 0 || diffMin === 1;
  });

  const next = new Date(now);
  const nextSlot = slots.find((m) => m > utcMin || (m === utcMin && utcSec === 0));

  if (nextSlot !== undefined) {
    next.setUTCMinutes(nextSlot, 0, 0);
  } else {
    next.setUTCHours(now.getUTCHours() + 1, 7, 0, 0);
  }

  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const mins = String(Math.floor(diffSec / 60)).padStart(2, "0");
  const secs = String(diffSec % 60).padStart(2, "0");

  return {
    isDeploying: justPassed,
    formatted: justPassed ? "DEPLOYING..." : `${mins}:${secs}`,
    targetLocalTime: justPassed ? "IN PROGRESS" : next.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    remainingSeconds: diffSec
  };
}

export function startBatchCountdown(onTick) {
  onTick(getNextBatchCountdown());
  return setInterval(() => onTick(getNextBatchCountdown()), 1000);
}
