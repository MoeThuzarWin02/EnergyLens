
import {
  collection,
  getDocs,
  getCountFromServer,
  doc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  documentId,
  limit,
  startAfter,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

// Manager record categories
export const RECORD_COLLECTIONS = [
  {
    key: "Energy Data Entry",
    collection: COLLECTIONS.ENERGY_DATA,
    label: "Energy Records",
  },
  {
    key: "Cost Data Entry",
    collection: COLLECTIONS.COST_DATA,
    label: "Cost Records",
  },
  {
    key: "Operational Data Entry",
    collection: COLLECTIONS.OPERATIONAL_DATA,
    label: "Operational Records",
  },
  {
    key: "Equipment Registration",
    collection: COLLECTIONS.EQUIPMENT,
    label: "Equipment Records",
  },
  {
    key: "Environmental Data Entry",
    collection: COLLECTIONS.ENVIRONMENTAL_DATA,
    label: "Environmental Records",
  },
];

// Get total document counts without downloading every document
export async function getManagerRecordCounts() {
  const results = await Promise.all(
    RECORD_COLLECTIONS.map(async (category) => {
      const ref = collection(db, category.collection);
      const snapshot = await getCountFromServer(ref);

      return [category.key, snapshot.data().count];
    })
  );

  return Object.fromEntries(results);
}

// Retrieve one page from one category
async function fetchCategoryPage(category, pageSize, cursor) {
  const ref = collection(db, category.collection);

  const constraints = [
    orderBy(documentId()),
  ];

  if (cursor) {
    constraints.push(startAfter(cursor));
  }

  constraints.push(limit(pageSize + 1));

  const q = query(ref, ...constraints);
  const snapshot = await getDocs(q);

  const hasMore = snapshot.docs.length > pageSize;
  const pageDocs = snapshot.docs.slice(0, pageSize);

  const records = pageDocs.map((item) => {
    const data = item.data();

    return {
      ...data,
      id: item.id,
      firestoreCollection: category.collection,
      category: category.key,
      record_date:
        data.record_date ||
        data.timestamp ||
        data.createdAt ||
        data.created_at ||
        data.effective_date ||
        null,
    };
  });

  return {
    records,
    cursor: pageDocs.length
      ? pageDocs[pageDocs.length - 1]
      : cursor || null,
    hasMore,
  };
}

// Retrieve a page from one category or all five categories
export async function getManagerRecordsPage({
  categoryKey = "All",
  pageSize = 50,
  cursors = {},
} = {}) {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("Invalid page size.");
  }

  const selectedCategories =
    categoryKey === "All"
      ? RECORD_COLLECTIONS
      : RECORD_COLLECTIONS.filter(
          (item) => item.key === categoryKey
        );

  if (!selectedCategories.length) {
    throw new Error("Invalid record category.");
  }

  const results = await Promise.all(
    selectedCategories.map(async (category) => {
      const page = await fetchCategoryPage(
        category,
        pageSize,
        cursors[category.key] || null
      );

      return [category.key, page];
    })
  );

  return Object.fromEntries(results);
}

// Get counts for all five categories
// Retained separately from page retrieval
export async function getAllManagerRecordsCount() {
  return getManagerRecordCounts();
}


// Retrieve all Manager records from Firestore
export async function getAllManagerRecords() {
  const results = await Promise.all(
    RECORD_COLLECTIONS.map(async (category) => {
      const snapshot = await getDocs(
        collection(db, category.collection)
      );

      const records = snapshot.docs.map((item) => {
        const data = item.data();

        return {
          ...data,
          id: item.id,
          firestoreCollection: category.collection,
          category: category.key,
          record_date:
            data.record_date ||
            data.timestamp ||
            data.createdAt ||
            data.created_at ||
            data.effective_date ||
            null,
        };
      });

      return [category.key, records];
    })
  );

  return Object.fromEntries(results);
}


// Update a Firestore record
export async function updateManagerRecord(
  collectionName,
  recordId,
  updatedFields
) {
  if (!collectionName || !recordId) {
    throw new Error(
      "Collection name and record ID are required."
    );
  }

  const recordRef = doc(db, collectionName, recordId);

  await updateDoc(recordRef, {
    ...updatedFields,
    updatedAt: serverTimestamp(),
  });

  return true;
}

// Delete a Firestore record
export async function deleteManagerRecord(
  collectionName,
  recordId
) {
  if (!collectionName || !recordId) {
    throw new Error(
      "Collection name and record ID are required."
    );
  }

  const recordRef = doc(db, collectionName, recordId);

  await deleteDoc(recordRef);

  return true;
}
