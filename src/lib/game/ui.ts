export type ToastKind = 'info' | 'success' | 'error';

export type ToastMessage = {
	id: number;
	message: string;
	kind: ToastKind;
};
