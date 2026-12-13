import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { connectDrive, disconnectDrive, DriveAuthError, googleClientId, hasDriveToken, wasConnectedBefore } from "@/lib/drive";

/** Tracks whether this browser currently holds a valid Google Drive token. */
export function useDrive(loginHint?: string | undefined) {
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setConnected(hasDriveToken());
    setReady(true);
  }, []);

  const connect = useCallback(async () => {
    setBusy(true);
    try {
      await connectDrive({ loginHint });
      setConnected(true);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't connect to Google Drive.");
      return false;
    } finally {
      setBusy(false);
    }
  }, [loginHint]);

  const disconnect = useCallback(() => {
    disconnectDrive();
    setConnected(false);
  }, []);

  /** Call from catch blocks: flips back to "disconnected" when Google says the token ended. */
  const handleError = useCallback((e: unknown, fallback: string) => {
    if (e instanceof DriveAuthError) setConnected(false);
    toast.error(e instanceof Error ? e.message : fallback);
  }, []);

  return { connected, busy, ready, connect, disconnect, handleError, configured: !!googleClientId(), returning: wasConnectedBefore() };
}
