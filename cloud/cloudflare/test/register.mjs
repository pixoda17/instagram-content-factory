// node --import ./cloud/cloudflare/test/register.mjs : maps "cloudflare:workers" to a local shim so the real Worker
// entry (src/worker.js) can be imported and tested in Node.
import { register } from "node:module";
register("./cf-loader.mjs", import.meta.url);
