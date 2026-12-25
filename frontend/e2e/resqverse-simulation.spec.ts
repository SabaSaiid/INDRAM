import { test, expect } from './fixtures';

test.describe('RESQVERSE scenario mode', () => {
  test('runs locally, changes its flood grid and resets deterministically', async ({ page }) => {
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));

    await page.goto('/resqverse');
    await expect(page.getByText('RESQVERSE', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Open map data snapshot', { exact: true }).first()).toBeVisible();
    await page.getByRole('navigation', { name: 'RESQVERSE workspace' }).getByRole('button', { name: 'Scenario Lab' }).click();
    await expect(page.getByText('SCENARIO · SYNTHETIC · NOT LIVE')).toBeVisible();

    await expect(page.getByTestId('flood-cell-count')).toHaveText(/^\d+$/);
    const initialCells = await page.getByTestId('flood-cell-count').innerText();
    const slider = page.getByRole('slider', { name: 'Simulated water level' });
    await slider.focus();
    await slider.press('End');
    await expect(page.getByTestId('flood-cell-count')).not.toHaveText(initialCells);

    await page.getByRole('button', { name: 'Reset scenario' }).click();
    await expect(page.getByTestId('flood-cell-count')).toHaveText(initialCells);
    await page.getByRole('button', { name: 'Open Response Planner' }).click();
    await page.getByRole('button', { name: 'Calculate route' }).click();
    const compare = page.getByRole('complementary', { name: 'Response Planner' });
    await expect(compare.getByText('Baseline', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Close exercise segment' }).click();
    await expect(compare.getByText('Flood grid + manual')).toBeVisible();
    await compare.getByRole('button', { name: 'Assign SIM UNIT 01' }).click();
    await expect(compare.getByText('1 / 1 assigned', { exact: true })).toBeVisible();

    await page.getByRole('navigation', { name: 'RESQVERSE workspace' }).getByRole('button', { name: 'Scenario Lab' }).click();
    await slider.press('End');
    await page.getByRole('button', { name: 'Open Response Planner' }).click();
    await expect(compare.getByText('No route with exercise closures', { exact: true })).toBeVisible();
    await expect(compare.getByText('0 / 1 assigned', { exact: true })).toBeVisible();
    await expect(compare.getByRole('button', { name: 'Assign SIM UNIT 01' })).toBeDisabled();

    await page.getByRole('navigation', { name: 'RESQVERSE workspace' }).getByRole('button', { name: 'Scenario Lab' }).click();
    await page.getByRole('combobox', { name: 'Training scenario' }).selectOption('fire');
    await expect(slider).toHaveCount(0);
    await page.getByRole('button', { name: 'Open Response Planner' }).click();
    await page.getByRole('button', { name: 'Calculate route' }).click();
    await page.getByRole('button', { name: 'Close exercise segment' }).click();
    await expect(compare.getByText('1 · Manual', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Live Data', exact: true }).click();
    await expect(page.getByText('SCENARIO · SYNTHETIC · NOT LIVE')).toHaveCount(0);
    expect(failures, 'RESQVERSE threw during its local simulation').toEqual([]);
  });
});
