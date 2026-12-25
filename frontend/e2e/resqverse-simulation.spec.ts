import { test, expect } from './fixtures';

test.describe('RESQVERSE scenario mode', () => {
  test('runs locally, changes its flood grid and resets deterministically', async ({ page }) => {
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));

    await page.goto('/resqverse');
    await expect(page.getByText('RESQVERSE', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('SIMULATION · SYNTHETIC DATA · NOT LIVE FIELD CONDITIONS')).toBeVisible();

    const initialCells = await page.getByTestId('flood-cell-count').innerText();
    const slider = page.getByRole('slider', { name: 'Simulated water level' });
    await slider.focus();
    await slider.press('End');
    await expect(page.getByTestId('flood-cell-count')).not.toHaveText(initialCells);

    await page.getByRole('button', { name: 'Reset scenario' }).click();
    await expect(page.getByTestId('flood-cell-count')).toHaveText(initialCells);
    expect(failures, 'RESQVERSE threw during its local simulation').toEqual([]);
  });
});
