import { join } from "node:path";

/** Where employee-uploaded files (photos) live on disk, shared by the upload routes and the poster renderer. */
export const UPLOADS_ROOT = join(process.cwd(), "uploads");
