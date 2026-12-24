/* web/inbox.js with a store in memory: node has no IndexedDB (tests/box_chrome.sh uses the real one). */
"use strict";
const Inbox = require("../web/inbox.js"), copy = (x) => JSON.parse(JSON.stringify(x));
module.exports = () => {
  const months = {}, meta = {};
  Inbox.use({
    async read(id, from) { return copy({ meta: meta[id] || {}, months: Object.fromEntries(Object.entries(months).filter(([k]) => k.startsWith(id + "/") && k >= id + "/" + from)) }); },
    async write(id, m, x) { Object.assign(months, copy(m)); meta[id] = copy(x); },
    async drop(id) { for (const k of Object.keys(months)) if (k.startsWith(id + "/")) delete months[k]; delete meta[id]; },
  });
  return { months, meta };
};
