// Receives "publish this post" messages from Vercel Queues at the exact time.
import { handleCallback } from "@vercel/queue";
import { processPost } from "../lib/posts.js";

export const POST = handleCallback(async (message) => {
  console.log(`Post ${message.id}: ${await processPost(message)}`);
});
