// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import Planning from './Planning';

const { scenarios, budgets } = vi.hoisted(() => ({ scenarios: vi.fn(), budgets: vi.fn() }));
vi.mock('../../utils/auth', () => ({
  useAuth: () => ({ isAuthenticated: true, getAccessToken: async () => 'token' }),
}));
vi.mock('../../services/categoryService', () => ({
  getAllCategoryDataNeon: async () => ({
    allCategories: [{ categoryId: 1, name: 'Salary', type: 'Income' }],
    parentCategories: [],
    categoryMappings: [],
  }),
}));
vi.mock('../../services/scenarioService', () => ({ getScenariosNeon: scenarios }));
vi.mock('../../services/planningService', () => ({ getPlanningBudgetsNeon: budgets }));
vi.mock('../ScenarioManager/ScenarioManager', () => ({ default: () => null }));
vi.mock('../Summary/PieChart/D3PieChart', () => ({ default: () => null }));

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  scenarios.mockResolvedValue([{ scenarioId: 7, name: 'Home' }]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

function renderPlanning() {
  return render(<ThemeProvider><Planning /></ThemeProvider>);
}

test('only shows a bar until both scenarios and the selected budget resolve', async () => {
  let finish!: (rows: object[]) => void;
  budgets.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const { container } = renderPlanning();
  expect(screen.getByRole('progressbar', { name: 'Loading planning' })).toBeTruthy();
  expect(container.textContent).toBe('');
  await waitFor(() => expect(budgets).toHaveBeenCalledWith('token', 7));
  expect(container.textContent).toBe('');
  await act(async () => finish([{ categoryId: 1, plannedAmount: 1200 }]));
  expect(screen.getByText(/Monthly Budget/)).toBeTruthy();
  expect(screen.getAllByText('$100').length).toBeGreaterThan(0);
  expect(screen.queryByRole('progressbar', { name: 'Loading planning' })).toBeNull();
});

test('shows the setup prompt only after confirming there are no scenarios', async () => {
  scenarios.mockResolvedValue([]);
  renderPlanning();
  expect(screen.queryByText('Create Scenario')).toBeNull();
  expect(await screen.findByText('Create Scenario')).toBeTruthy();
  expect(budgets).not.toHaveBeenCalled();
});

test('failed budget requests have a retry action and never show an empty editor', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  budgets.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
  renderPlanning();
  expect(await screen.findByText('Failed to load this budget.')).toBeTruthy();
  expect(screen.queryByText('Save')).toBeNull();
  fireEvent.click(screen.getByText('Retry'));
  expect(await screen.findByText(/Monthly Budget/)).toBeTruthy();
});
