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

const BATCH_RUN_CACHE_KEY = "gh-batch-run:Rohitpvt/GitStore";
const BATCH_RUN_CACHE_TTL_MS = 20 * 1000;

let liveRunState = {
  isRunning: false,
  status: "completed",
  runId: null,
  updatedAt: null
};

async function refreshLiveRunStatus() {
  try {
    const cachedRaw = sessionStorage.getItem(BATCH_RUN_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (Date.now() - cached.ts < BATCH_RUN_CACHE_TTL_MS) {
        liveRunState = cached.state;
        return liveRunState;
      }
    }
  } catch {}

  try {
    const res = await fetch(
      "https://api.github.com/repos/Rohitpvt/GitStore/actions/workflows/batch-deploy.yml/runs?per_page=1"
    );
    if (!res.ok) return liveRunState;
    const data = await res.json();
    const latest = Array.isArray(data?.workflow_runs) ? data.workflow_runs[0] : null;
    if (latest) {
      const status = String(latest.status || "completed");
      liveRunState = {
        isRunning: ["in_progress", "queued", "waiting", "pending"].includes(status),
        status,
        runId: latest.id || null,
        updatedAt: latest.updated_at || null
      };
      try {
        sessionStorage.setItem(BATCH_RUN_CACHE_KEY, JSON.stringify({ ts: Date.now(), state: liveRunState }));
      } catch {}
    }
  } catch {}
  return liveRunState;
}

export function getNextBatchCountdown(now = new Date()) {
  const slots = [7, 27, 47];
  const utcMin = now.getUTCMinutes();
  const utcSec = now.getUTCSeconds();

  // Compute the most recent scheduled slot time (in ms)
  const prevSlot = [...slots].reverse().find((m) => m <= utcMin);
  const lastSlotDate = new Date(now);
  if (prevSlot !== undefined) {
    lastSlotDate.setUTCMinutes(prevSlot, 0, 0);
  } else {
    lastSlotDate.setUTCHours(now.getUTCHours() - 1, 47, 0, 0);
  }
  const sinceLastSlotSec = Math.floor((now.getTime() - lastSlotDate.getTime()) / 1000);
  const lastRunMs = liveRunState.updatedAt ? Date.parse(liveRunState.updatedAt) : 0;
  const awaitingCurrentSlot =
    sinceLastSlotSec >= 0 &&
    sinceLastSlotSec < 300 &&
    lastRunMs < lastSlotDate.getTime();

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
  const isDeploying = Boolean(liveRunState.isRunning || awaitingCurrentSlot);

  return {
    isDeploying,
    formatted: isDeploying ? "DEPLOYING..." : `${mins}:${secs}`,
    targetLocalTime: isDeploying
      ? (liveRunState.isRunning ? "LIVE RUN ACTIVE" : "AWAITING RUNNER")
      : next.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    remainingSeconds: diffSec,
    runStatus: liveRunState.status
  };
}

export function startBatchCountdown(onTick) {
  let tickCount = 0;
  let wasRunning = false;
  let initialCompletedRunId = null;

  const handleStatusRefresh = () => {
    const completedTransition =
      (wasRunning && !liveRunState.isRunning) ||
      (liveRunState.status === "completed" &&
        initialCompletedRunId &&
        liveRunState.runId &&
        liveRunState.runId !== initialCompletedRunId);

    wasRunning = liveRunState.isRunning;
    if (!initialCompletedRunId && liveRunState.status === "completed" && liveRunState.runId) {
      initialCompletedRunId = liveRunState.runId;
    }
    onTick({ ...getNextBatchCountdown(), justCompleted: Boolean(completedTransition) });
  };

  onTick({ ...getNextBatchCountdown(), justCompleted: false });
  refreshLiveRunStatus().then(handleStatusRefresh);
  return setInterval(() => {
    tickCount += 1;
    const state = getNextBatchCountdown();
    const pollEvery = state.isDeploying || state.remainingSeconds <= 15 ? 10 : 30;
    if (tickCount % pollEvery === 0) {
      refreshLiveRunStatus().then(handleStatusRefresh);
    }
    onTick({ ...state, justCompleted: false });
  }, 1000);
}
