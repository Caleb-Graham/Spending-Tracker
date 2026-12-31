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

test('keeps the planning layout visible while waiting for scenarios and saved amounts', async () => {
  let finish!: (rows: object[]) => void;
  budgets.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  renderPlanning();
  expect(screen.getByRole('heading', { name: 'Planning' })).toBeTruthy();
  expect(screen.getByText(/Monthly Budget/)).toBeTruthy();
  expect(screen.getByText('Allocated')).toBeTruthy();
  expect(screen.queryByText(/Create a scenario/i)).toBeNull();
  const spinner = screen.getByRole('progressbar', { name: 'Loading planning' });
  const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  await waitFor(() => expect(budgets).toHaveBeenCalledWith('token', 7));
  expect(screen.getByText('Home')).toBeTruthy();
  expect(spinner.isConnected).toBe(true);
  expect(screen.queryByText(/No income categories/)).toBeNull();
  expect(screen.queryAllByText('$0')).toHaveLength(0);
  expect(save.disabled).toBe(true);
  await act(async () => finish([{ categoryId: 1, plannedAmount: 1200 }]));
  expect(save.disabled).toBe(false);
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
  await waitFor(() => expect(screen.queryByRole('progressbar', { name: 'Loading planning' })).toBeNull());
  expect(screen.getByText('Home')).toBeTruthy();
});
