import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Box, Typography } from '@mui/material';

// Build 9: the QR image for a paid ticket. The code inside is signed by the
// server and holds only the booking reference, never a name or an email.
// We only call the encoder; how it draws the squares is not our business.
export default function TicketQr({ code, reference }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let ignore = false;
    QRCode.toDataURL(code, { errorCorrectionLevel: 'M', margin: 2, width: 200 })
      .then((url) => {
        if (!ignore) setSrc(url);
      })
      .catch(() => {
        if (!ignore) setSrc('');
      });
    return () => {
      ignore = true;
    };
  }, [code]);

  if (!src) return null;
  return (
    <Box sx={{ mt: 2 }}>
      <img src={src} width={200} height={200} alt={`QR code for ticket ${reference}`} />
      <Typography variant="body2" color="text.secondary">
        Show this at the door.
      </Typography>
    </Box>
  );
}
