import { useEffect, useMemo, useState } from "react";
import { openRearCamera } from "./camera.ts";
import { loadCapture } from "./capture.ts";
import { Home } from "./Home.tsx";
import { Session, type Source } from "./Session.tsx";
import type { TableSizeId } from "./engine/table.ts";

type Screen =
  | { name: "home" }
  | { name: "session"; source: Source };

export default function App() {
  const demo = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has("demo") || params.has("s");
  }, []);
  const [tableSize, setTableSize] = useState<TableSizeId>("9");
  const [screen, setScreen] = useState<Screen>(demo ? { name: "session", source: { kind: "sample" } } : { name: "home" });
  const [cameraError, setCameraError] = useState("");
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(!demo);

  useEffect(() => {
    if (demo) return;
    let cancel = false;
    loadCapture()
      .then((saved) => {
        if (cancel) return;
        if (saved) setScreen({ name: "session", source: { kind: "kept", url: saved.url } });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancel) setBooting(false);
      });
    return () => {
      cancel = true;
    };
  }, [demo]);

  async function openCamera() {
    setCameraError("");
    const saved = await loadCapture().catch(() => null);
    if (saved) {
      setScreen({ name: "session", source: { kind: "kept", url: saved.url } });
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser only opens the camera on HTTPS, or on localhost. A photo still works.");
      return;
    }
    setBusy(true);
    try {
      const stream = await openRearCamera("environment");
      setScreen({ name: "session", source: { kind: "camera", stream } });
    } catch (error) {
      setCameraError(cameraMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function openPhoto(file: File) {
    if (!file.type.startsWith("image/")) {
      setCameraError("That file isn't a picture.");
      return;
    }
    const url = URL.createObjectURL(file);
    setScreen({ name: "session", source: { kind: "image", url } });
  }

  function back() {
    setScreen((current) => {
      if (current.name === "session" && current.source.kind === "image") URL.revokeObjectURL(current.source.url);
      return { name: "home" };
    });
  }

  if (booting) return <main className="home" />;

  if (screen.name === "session") {
    return (
      <Session
        source={screen.source}
        initialSize={tableSize}
        onBack={back}
        onRetake={() => void openCamera()}
      />
    );
  }

  return (
    <Home
      tableSize={tableSize}
      onTableSize={setTableSize}
      onCamera={openCamera}
      onPhoto={openPhoto}
      onSample={() => setScreen({ name: "session", source: { kind: "sample" } })}
      cameraError={cameraError}
      busy={busy}
    />
  );
}

function cameraMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera permission is blocked. Allow it for this site in the browser settings, or use a photo.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "No usable camera was found. You can still open a photo.";
  }
  if (name === "NotReadableError") {
    return "The camera is busy in another app.";
  }
  return "The camera didn't open. You can still use a photo.";
}
