import { useState } from "react";
import { Box, MenuItem, Paper, Stack, TextField, Typography, useTheme } from "@mui/material";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  filterRealEstateTransactions,
  summarizeRealEstateTransactions,
  type RealEstateTransaction,
} from "../../services/realEstateService";
import type { RealEstatePageData } from "./RealEstate";
import RealEstateTotals, { realEstateCurrency } from "./RealEstateTotals";

const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short" });
const axisCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

export default function RealEstateDashboard({ data }: { data: RealEstatePageData }) {
  const theme = useTheme();
  const currentYear = String(new Date().getFullYear());
  const [year, setYear] = useState(currentYear);
  const [propertyId, setPropertyId] = useState(0);
  const years = Array.from(new Set([
    currentYear, year, ...data.transactions.map(({ date }) => date.slice(0, 4)),
  ])).sort().reverse();

  const transactions = filterRealEstateTransactions(data.transactions, {
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    realEstatePropertyId: propertyId,
  });
  const byMonth = new Map<string, RealEstateTransaction[]>();
  for (const transaction of transactions) {
    const month = transaction.date.slice(5, 7);
    const entries = byMonth.get(month) ?? [];
    entries.push(transaction);
    byMonth.set(month, entries);
  }
  const monthly = Array.from({ length: 12 }, (_, index) => ({
    month: monthFormatter.format(new Date(2000, index, 1)),
    ...summarizeRealEstateTransactions(byMonth.get(String(index + 1).padStart(2, "0")) ?? []),
  }));

  return (
    <Box className="real-estate-section">
      <Stack direction={{ xs: "column", sm: "row" }} gap={2} justifyContent="space-between">
        <Typography variant="h5" component="h2">Dashboard</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <TextField select size="small" label="Year" value={year} onChange={(event) => setYear(event.target.value)}>
            {years.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Property" value={propertyId} sx={{ minWidth: 160 }}
            onChange={(event) => setPropertyId(Number(event.target.value))}>
            <MenuItem value={0}>All properties</MenuItem>
            {data.properties.map((property) => (
              <MenuItem key={property.realEstatePropertyId} value={property.realEstatePropertyId}>
                {property.name}{property.isArchived ? " (archived)" : ""}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </Stack>

      <RealEstateTotals totals={summarizeRealEstateTransactions(transactions)} />
      <Paper className="real-estate-panel">
        <Typography variant="h6" component="h3" sx={{ mb: 2 }}>Monthly income and expenses</Typography>
        {transactions.length === 0 ? (
          <Typography color="text.secondary">No transactions recorded for this selection.</Typography>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={monthly} margin={{ right: 8 }} aria-label={`Monthly recorded income and expenses for ${year}`}>
              <CartesianGrid vertical={false} stroke={theme.palette.divider} />
              <XAxis dataKey="month" tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} tickMargin={6} />
              <YAxis width={54} tickFormatter={(value: number) => axisCurrency.format(value)}
                tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} />
              <Tooltip
                formatter={(value) => typeof value === "number" ? realEstateCurrency.format(value) : value}
                contentStyle={{ backgroundColor: theme.palette.background.paper, borderColor: theme.palette.divider }}
                cursor={{ fill: theme.palette.action.hover }}
              />
              <Legend />
              <Bar dataKey="income" name="Income" fill={theme.palette.success.main} radius={[3, 3, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill={theme.palette.error.main} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Paper>
    </Box>
  );
}
