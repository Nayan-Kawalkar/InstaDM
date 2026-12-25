import { useStore } from "../store";
import { Alert, Button, CopyButton, Modal, ReadOnly } from "../ui";

const FAILED: Record<string, string> = {
  expired: "The sign-in took too long or was opened in another browser. Try again.",
  cancelled: "The sign-in was cancelled.",
  permission: "Tick both YouTube boxes on Google's page, then try again.",
  api: "Turn on “YouTube Data API v3” in your Google Cloud project, then try again.",
  nochannel: "That Google account has no YouTube channel.",
  secret: "The Google client secret is wrong. In Vercel, set GOOGLE_CLIENT_SECRET to the secret of the same client as GOOGLE_CLIENT_ID, then redeploy.",
  failed: "Google didn't complete the sign-in. Try again.",
  error: "InstaDM couldn't finish connecting. Try again in a minute.",
};
/** What Google's sign-in ended with, read once from the address bar. */
export function takeSignInResult() {
  const url = new URL(location.href);
  const result = url.searchParams.get("youtube");
  if (!result) return null;
  url.searchParams.delete("youtube");
  history.replaceState(null, "", url);
  return result === "connected" ? { ok: true as const } : { ok: false as const, error: FAILED[result] ?? FAILED.failed };
}

export function ConnectYouTube({ accountId, name, ready, onClose }: { accountId: string; name: string; ready: boolean; onClose: () => void }) {
  const { data } = useStore();
  const redirect = `${location.origin}/api/youtube`;
  return (
    <Modal wide onClose={onClose} title={`Connect YouTube to ${name}`} description="Videos you schedule for YouTube go to the channel you choose."
        footer={<>
          <Button variant="secondary" onPress={onClose}>{ready ? "Cancel" : "Close"}</Button>
          {ready && <Button onPress={() => location.assign(`/api/youtube?account=${encodeURIComponent(accountId)}`)}>Continue to Google</Button>}
        </>}>
        {ready ? (
          <ol className="flex list-decimal flex-col gap-2 ps-5 text-base text-fg-2">
            <li>Choose the Google account that has the channel.</li>
            <li>If Google says it hasn't verified the app, choose Advanced, then continue. The app is {data.owner ? "your own" : "run by the owner of this InstaDM"}.</li>
            <li>Tick both YouTube boxes: upload videos, and view your account.</li>
          </ol>
        ) : !data.owner ? <Alert tone="warning" title="Not set up yet">Ask the owner of this InstaDM to set up YouTube.</Alert> : (
          <div className="flex flex-col gap-4">
            <p className="text-base text-fg-2">Do this once. It's free.</p>
            <ol className="flex list-decimal flex-col gap-2 ps-5 text-base text-fg-2">
              <li>Go to console.cloud.google.com and create a project.</li>
              <li>In APIs &amp; Services → Library, enable YouTube Data API v3.</li>
              <li>In the OAuth consent screen, choose External, fill in the app name and your email, then Publish app. If it stays in Testing, YouTube disconnects every 7 days.</li>
              <li>In Credentials, create an OAuth client ID of type Web application, with this redirect address:</li>
            </ol>
            <ReadOnly label="Redirect address" value={redirect}><CopyButton value={redirect} size="xs" /></ReadOnly>
            <ol start={5} className="flex list-decimal flex-col gap-2 ps-5 text-base text-fg-2">
              <li>In Vercel → Settings → Environment Variables, add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then redeploy.</li>
            </ol>
          </div>
        )}
    </Modal>
  );
}
