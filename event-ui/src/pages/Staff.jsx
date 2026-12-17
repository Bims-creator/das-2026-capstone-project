import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { checkIn, listEvents } from '../api/api.js';
import { formatDate } from '../lib/format.js';

// Build 9 (S14, S15): staff pick the event they are working at, then scan or
// paste a ticket's code. The server decides; this page only shows the answer.

const REFUSED_TITLE = {
  INVALID_TICKET: 'Not a valid ticket',
  WRONG_EVENT: 'Wrong event',
  TICKET_NOT_VALID: 'Ticket cannot be used',
  ALREADY_CHECKED_IN: 'Already used',
  RATE_LIMITED: 'Slow down',
};

// The server sends times as ISO text (2026-12-17T21:44:08.612Z). Show them the way people read dates.
const readableTimes = (text = '') => text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (iso) => formatDate(iso));

// The browser's built-in QR reader, where there is one (Chrome on Android and
// macOS, for example). Everywhere else, staff paste the code.
const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window;

function CameraScanner({ onCode, onStop }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((media) => {
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        videoRef.current.srcObject = media;
        return videoRef.current.play().then(() => {
          timer = setInterval(async () => {
            try {
              const [found] = await detector.detect(videoRef.current);
              if (found?.rawValue) onCode(found.rawValue);
            } catch {
              // a frame that could not be read: try the next one
            }
          }, 300);
        });
      })
      .catch(() => setError('Could not open the camera. Paste the code instead.'));

    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onCode]);

  return (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      {error ? <Alert severity="warning">{error}</Alert> : <video ref={videoRef} muted playsInline width={320} aria-label="Camera" />}
      <Button onClick={onStop}>Stop camera</Button>
    </Stack>
  );
}

export default function Staff() {
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState('');
  const [eventId, setEventId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null); // { ok: true, ... } or { ok: false, code, message }
  const lastScan = useRef({ code: '', at: 0 });
  const choices = useRef([]);

  // There can be thousands of events, so staff search for theirs by name.
  useEffect(() => {
    let ignore = false;
    const timer = setTimeout(() => {
      listEvents({ q: search, limit: 50 })
        .then(({ events: list }) => {
          if (!ignore) setEvents(list);
        })
        .catch((err) => {
          if (!ignore) setResult({ ok: false, code: 'ERROR', message: `Could not load events. ${err.message}` });
        });
    }, 300);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [search]);

  // Keep the chosen event in the list even when a new search would hide it.
  const chosen = events.some((event) => event.id === eventId) ? [] : choices.current.filter((event) => event.id === eventId);
  const options = [...chosen, ...events];

  async function submit(text) {
    const value = text.trim();
    if (!eventId || !value || busy) return;
    setBusy(true);
    try {
      const admitted = await checkIn(eventId, value);
      setResult({ ok: true, ...admitted });
      setCode('');
    } catch (err) {
      setResult({ ok: false, code: err.code, message: err.message });
    } finally {
      setBusy(false);
    }
  }

  // The camera keeps one callback for its whole life, so it calls the latest submit through a ref.
  const submitRef = useRef(submit);
  submitRef.current = submit;

  // The camera sees the same QR many times a second. Send each code once.
  const onCameraCode = useCallback((text) => {
    const now = Date.now();
    if (text === lastScan.current.code && now - lastScan.current.at < 3000) return;
    lastScan.current = { code: text, at: now };
    submitRef.current(text);
  }, []);

  return (
    <Stack spacing={3} sx={{ maxWidth: 640 }}>
      <Typography variant="h4" component="h1">
        Check-in
      </Typography>

      <TextField label="Find your event" value={search} onChange={(e) => setSearch(e.target.value)} />

      <TextField
        select
        label="Event"
        value={eventId}
        onChange={(e) => {
          setEventId(e.target.value);
          choices.current = options;
          setResult(null);
        }}
      >
        {options.map((event) => (
          <MenuItem key={event.id} value={event.id}>
            {event.title} · {event.city} · {formatDate(event.startsAt)}
          </MenuItem>
        ))}
      </TextField>

      <Box component="form" onSubmit={(e) => { e.preventDefault(); submit(code); }}>
        <Stack spacing={2}>
          <TextField
            label="Ticket code"
            helperText="Scan the QR code, or paste the code that a scanner app shows."
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={!eventId}
            multiline
            minRows={2}
          />
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" disabled={!eventId || !code.trim() || busy}>
              {busy ? 'Checking…' : 'Check in'}
            </Button>
            {canScan && !scanning && (
              <Button disabled={!eventId} onClick={() => setScanning(true)}>
                Scan with camera
              </Button>
            )}
          </Stack>
        </Stack>
      </Box>

      {scanning && eventId && <CameraScanner onCode={onCameraCode} onStop={() => setScanning(false)} />}

      <div aria-live="polite">
        {result?.ok && (
          <Alert severity="success" variant="filled">
            <strong>Admit {result.quantity}</strong> · {result.tierName} · ticket {result.reference}
          </Alert>
        )}
        {result && !result.ok && (
          <Alert severity="error" variant="filled">
            <strong>{REFUSED_TITLE[result.code] ?? 'Refused'}.</strong> {readableTimes(result.message)}
          </Alert>
        )}
      </div>
    </Stack>
  );
}
