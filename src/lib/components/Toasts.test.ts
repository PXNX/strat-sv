import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import Toasts from './Toasts.svelte';

describe('Toasts', () => {
	it('renders nothing when there are no toasts', () => {
		const { container } = render(Toasts, { props: { toasts: [] } });
		expect(container.querySelector('.toast')).toBeNull();
	});

	it('renders every toast with its message', () => {
		render(Toasts, {
			props: {
				toasts: [
					{ id: 1, message: 'Factory built', kind: 'success' },
					{ id: 2, message: 'Not enough equipment', kind: 'error' }
				]
			}
		});

		expect(screen.getByText('Factory built')).toBeInTheDocument();
		expect(screen.getByText('Not enough equipment')).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Dismiss notification' })).toHaveLength(2);
	});

	it('dismisses a single toast', async () => {
		render(Toasts, {
			props: {
				toasts: [
					{ id: 1, message: 'First', kind: 'info' },
					{ id: 2, message: 'Second', kind: 'info' }
				]
			}
		});

		await fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss notification' })[0]);

		expect(screen.queryByText('First')).not.toBeInTheDocument();
		expect(screen.getByText('Second')).toBeInTheDocument();
	});
});
