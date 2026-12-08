/* Stands in for Node's `fs` in the browser bundle. Anchor's browser build
   still mentions it in a code path that only runs in Node. */
const empty = {};
export default empty;
