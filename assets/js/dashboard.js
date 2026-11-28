import {
  collection,
  query,
  where,
  orderBy,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

export async function fetchUserSubmissions(uid) {
  const q = query(
    collection(db, "submissions"),
    where("developerUid", "==", uid),
    orderBy("queueNumber", "desc")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
