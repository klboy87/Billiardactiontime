import type { TableSizeId } from "./engine/table.ts";
import { TABLE_SPECS } from "./engine/table.ts";

const SIZES: TableSizeId[] = ["7", "8", "9"];

export function Home({
  tableSize,
  onTableSize,
  onCamera,
  onPhoto,
  onSample,
  cameraError,
  busy,
}: {
  tableSize: TableSizeId;
  onTableSize: (size: TableSizeId) => void;
  onCamera: () => void;
  onPhoto: (file: File) => void;
  onSample: () => void;
  cameraError: string;
  busy: boolean;
}) {
  return (
    <main className="home">
      <div className="home-inner">
        <p className="brand">Billiard Action Time</p>
        <h1 className="wordmark">Shot Line</h1>
        <p className="lede">
          Point the phone at the table. Mark the pockets and the balls, and the line shows the cut,
          the ghost ball, and where the cue ball runs.
        </p>
        <ShotDiagram />
        <div className="actions">
          <button className="btn primary" type="button" onClick={onCamera} disabled={busy}>
            <strong>Open the camera</strong>
            <span>Rear camera, live. The picture stays on this phone.</span>
          </button>
          <label className="btn">
            <strong>Use a photo</strong>
            <span>A still from the camera roll works the same way.</span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onPhoto(file);
              }}
            />
          </label>
          <button className="btn" type="button" data-testid="load-sample" onClick={onSample}>
            <strong>Load the sample table</strong>
            <span>A measured 9 ft table, so you can read a shot immediately.</span>
          </button>
        </div>
        {cameraError ? <p className="callout">{cameraError}</p> : null}
        <p className="section-label">Playing surface</p>
        <div className="seg" role="radiogroup" aria-label="Table size">
          {SIZES.map((size) => {
            const spec = TABLE_SPECS[size];
            return (
              <button
                key={size}
                type="button"
                role="radio"
                aria-checked={tableSize === size}
                aria-pressed={tableSize === size}
                onClick={() => onTableSize(size)}
              >
                {spec.label}
                <small>
                  {spec.widthIn}×{spec.lengthIn}
                </small>
              </button>
            );
          })}
        </div>
        <p className="fine">
          Balls are 2¼ inches. Nothing is uploaded. Add Shot Line to your home screen and it opens
          full screen, like an app.{" "}
          <a href="https://billiardactiontime.com">billiardactiontime.com</a>
        </p>
      </div>
    </main>
  );
}

function ShotDiagram() {
  return (
    <svg className="diagram" viewBox="0 0 360 168" role="img" aria-label="A cue ball, a ghost ball, and a pocket line">
      <rect x="28" y="18" width="304" height="132" rx="18" fill="#0e6a4c" />
      <rect x="28" y="18" width="304" height="132" rx="18" fill="none" stroke="#8a5a32" strokeWidth="10" />
      <circle cx="46" cy="36" r="9" fill="#070809" />
      <circle cx="314" cy="36" r="9" fill="#070809" />
      <circle cx="46" cy="132" r="9" fill="#070809" />
      <circle cx="314" cy="132" r="9" fill="#070809" />
      <circle cx="180" cy="36" r="8" fill="#070809" />
      <circle cx="180" cy="132" r="8" fill="#070809" />
      <circle cx="58" cy="36" r="6" fill="none" stroke="#5dffe0" strokeWidth="2" />
      <line x1="250" y1="112" x2="168" y2="78" stroke="#f4efe4" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="168" cy="78" r="11" fill="none" stroke="#f4efe4" strokeWidth="2" />
      <circle cx="156" cy="64" r="11" fill="#f0c14d" />
      <line x1="156" y1="64" x2="62" y2="40" stroke="#f0c14d" strokeWidth="2.6" strokeLinecap="round" />
      <line x1="168" y1="78" x2="214" y2="118" stroke="#8fd0ff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="1.5 6" />
      <circle cx="250" cy="112" r="11" fill="#f6f1e6" />
      <text x="232" y="148" fill="#f4efe4" fontSize="11" fontFamily="Outfit, sans-serif">
        CUE
      </text>
    </svg>
  );
}
