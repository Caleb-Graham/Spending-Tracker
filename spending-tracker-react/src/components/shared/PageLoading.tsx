import LinearProgress from '@mui/material/LinearProgress';

export default function PageLoading({ label = 'Loading page' }: { label?: string }) {
  return <LinearProgress aria-label={label} sx={{ width: '100%' }} />;
}
