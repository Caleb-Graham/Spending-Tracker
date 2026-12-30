import { Box, Paper, Typography } from "@mui/material";
import type { summarizeRealEstateTransactions } from "../../services/realEstateService";

export const realEstateCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export default function RealEstateTotals({
  totals,
}: {
  totals: ReturnType<typeof summarizeRealEstateTransactions>;
}) {
  return (
    <Box className="real-estate-stat-grid" role="group" aria-label="Recorded transaction totals">
      {[
        { label: "Recorded income", amount: totals.income, tone: "income" },
        { label: "Recorded expenses", amount: totals.expenses, tone: "expense" },
        { label: "Net recorded", amount: totals.net, tone: "neutral" },
      ].map(({ label, amount, tone }) => (
        <Paper key={label} className={`real-estate-stat-card real-estate-stat-card--${tone}`}>
          <Typography variant="body2" color="text.secondary">{label}</Typography>
          <Typography variant="h5">{realEstateCurrency.format(amount)}</Typography>
        </Paper>
      ))}
    </Box>
  );
}
