import { Box, CircularProgress } from '@mui/material';

export default function PageLoading({ label = 'Loading page' }: { label?: string }) {
  return (
    <Box sx={{ display: 'grid', placeItems: 'center', minHeight: 240 }}>
      <CircularProgress aria-label={label} />
    </Box>
  );
}
