/**
 * @module @ursamu/jobs
 * @description full-featured jobs/request system for UrsaMU.
 *
 * Self-contained — provides its own types, database layer, and event hooks.
 * The engine (`@ursamu/mush`) is only used for infrastructure primitives
 * (DBO, addCmd, registerRoute, etc.); no jobs knowledge lives there.
 *
 * Install via `plugins.manifest.json`:
 * ```json
 * { "plugins": [{ "name": "jobs", "url": "https://github.com/UrsaMU/jobs-plugin", "ref": "v1.1.2" }] }
 * ```
 *
 * Subscribe to job lifecycle events in another plugin:
 * ```ts
 * import { jobHooks } from "@ursamu/jobs";
 * jobHooks.on("job:created", (job) => console.log(job.title));
 * ```
 */

// Domain types
export { VALID_BUCKETS } from "./src/types.ts";
export type { IJob, IJobAccess, IJobComment, JobBucket } from "./src/types.ts";

// Database layer
export {
  getAllBuckets,
  getBucketStaffIds,
  getNextJobNumber,
  isValidBucket,
  jobAccess,
  jobArchive,
  jobs,
  registerJobBuckets,
} from "./src/db.ts";
export type { IJobBucketOptions } from "./src/db.ts";

// Event hooks
export { jobHooks, registerJobActionHook } from "./src/hooks.ts";
export type { IJobHooks, JobHookMap } from "./src/hooks.ts";

// Select DSL + jgroups
export { runSelect } from "./src/select.ts";
export { expandJobGroup, type IJobGroup, jobGroups } from "./src/jgroups.ts";

// REST auth helpers (stable for tests / consumers)
export {
  canViewJob,
  flagSetFromRaw,
  isStaffFlagSet,
  presentJob,
  stripStaffComments,
} from "./src/rest-auth.ts";

// Format helpers (used by other plugins that render job data)
export {
  divider,
  footer,
  formatDate,
  formatJobList,
  formatTimeFull,
  formatTimeShort,
  getEscalation,
  header,
  isNew,
  isStaffFlags,
  jobDivider,
  jobFooter,
  jobHeader,
  WIDTH,
} from "./src/format.ts";

// Plugin entry point
export { default } from "./src/index.ts";
