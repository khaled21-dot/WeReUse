/**
 * The "Post an item" form that was started but not posted yet. It is kept in memory only (not in the
 * browser's storage), so it survives moving to other pages and coming back, and is gone after a page
 * reload, a logout or a different account logging in - and once the item is posted.
 */
let draft = null; // { userId, values, photos, pickupSpots }

/** this account's unfinished form, or null */
export const readListingDraft = (userId) => (draft && draft.userId === userId ? draft : null);

export const saveListingDraft = (userId, { values, photos, pickupSpots }) => {
  draft = { userId, values, photos, pickupSpots };
};

export const clearListingDraft = () => {
  draft = null;
};
