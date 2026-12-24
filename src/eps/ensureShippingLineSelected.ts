import {
    changeShippingLine,
    estimateTaxes,
    getOrderInitialData,
    getRefreshedApplicationState,
    getShippingAddress,
    getShippingLines,
    setTaxes,
} from '@boldcommerce/checkout-frontend-library';
import {Dispatch} from 'redux';
import {API_RETRY} from 'src/constants';
import {IShippingCheckOptions, shippingNotReadyError, verifyShippingBeforePayment} from 'src/library/verifyShippingBeforePayment';
import {actionAddError} from 'src/action';
import {getOrderedShipping, isSameShippingLine, pickShippingLine} from 'src/utils/shippingLineChoice';
import {getWalletOrderTotalShown, isWalletOrderTotalStale, resetWalletOrderTotal} from 'src/eps/walletOrderTotal';

/**
 * Wallet sheets: when the order ships, makes the selected line the one `pickShippingLine` names: the line the shopper chose when it
 * is offered, else Bold's line unless it is pickup or the custom quote, else the first offered line (pickup is last in the list).
 * The sheet then shows that line as selected (onRequireOrderData reads the order after this runs).
 * Only for the update callbacks that hand the order data back to the sheet. Runs while the wallet is still asking for order data, before the
 * shopper approves, so a failure here stops the sheet and nothing has been approved.
 */
export async function ensureShippingLineSelected(): Promise<void> {
    const {general_settings, requires_shipping: requiresShipping} = getOrderInitialData();
    const {selected_shipping: selectedShipping, available_shipping_lines: shippingLines} = getOrderedShipping();
    if (!requiresShipping || !shippingLines?.length) {
        return;
    }

    const line = pickShippingLine(selectedShipping, shippingLines);
    if (line && !isSameShippingLine(line, selectedShipping)) {
        const response = await changeShippingLine(line.id, API_RETRY);
        if (!response.success) {
            throw new Error('Unable to set the shipping method');
        }
        const taxResponse = general_settings.checkout_process.rsa_enabled
            ? await estimateTaxes(getShippingAddress(), API_RETRY)
            : await setTaxes(API_RETRY);
        if (!taxResponse.success) {
            throw new Error('Unable to update the taxes');
        }
    }
}

/**
 * Check only, never changes the order: reads the order from Bold and throws unless it ships with an offered line selected
 * (same id and code, or does not need shipping). For the PayPal update, where PayPal has already been answered and can't be told of a change,
 * so the pickup and custom quote switch of ensureShippingLineSelected is deliberately not applied here.
 */
export async function confirmShippingLineOnOrder(): Promise<void> {
    const refreshed = await getRefreshedApplicationState();
    if (!refreshed.success) {
        throw new Error('Unable to read the order');
    }
    if (!getOrderInitialData().requires_shipping) {
        return;
    }
    const {selected_shipping: selectedShipping, available_shipping_lines: shippingLines} = getOrderedShipping();
    if (!selectedShipping || !(shippingLines ?? []).some(offered => isSameShippingLine(offered, selectedShipping))) {
        throw new Error('Shipping is not on the order');
    }
}

/**
 * Wallet approval: fetches the shipping options for the address now on the order, so the check that follows compares the
 * selected line with the options for the full address (the options fetched during the sheet were for the partial one).
 * Never changes the selected line: the wallet already approved its amount. Throws when the options can't be fetched.
 */
export async function fetchShippingLinesBeforeApproval(): Promise<void> {
    const response = await getShippingLines(API_RETRY);
    if (!response.success) {
        throw new Error('Unable to fetch the shipping options');
    }
}

/**
 * Wallet flows, after the wallet has the amount: makes sure shipping is on the order before the payment is created or
 * taken, and that Bold's total is still the amount the wallet showed. Only reads and checks, it never changes the order.
 * Throws when it can't confirm (the shopper is shown an error), which stops the wallet before anything is taken.
 */
export async function requireShippingBeforePayment(dispatch: Dispatch, options: IShippingCheckOptions = {}): Promise<void> {
    // the payment SDK is told Bold's total only once it has passed the comparison with the amount the wallet showed
    const result = await dispatch(verifyShippingBeforePayment({...options, holdSdkUpdate: true}));
    if (!result.ok || !result.totals) {
        throw new Error('Shipping is not on the order');
    }
    // the page changed the order after the wallet was shown its amount: fail closed until a fresh amount is recorded
    if (isWalletOrderTotalStale()) {
        throw new Error('The order changed after the wallet showed its amount');
    }
    const totalShown = getWalletOrderTotalShown();
    if (totalShown !== undefined && totalShown !== result.totals.totalOrder) {
        throw new Error('The order total changed after the wallet showed it');
    }
    result.sendTotalToPaymentSdk?.();
}

/**
 * The same check at approval, after the shipping options for the full address are fetched (a failed fetch shows the same error
 * as a failed check). The selected line must also have the amount of the offered line with its id and code. The wallet is done
 * with the amount it showed, so that amount is cleared whether the check passes or not. Only reads and checks.
 */
export async function requireShippingBeforeApproval(dispatch: Dispatch): Promise<void> {
    try {
        try {
            await fetchShippingLinesBeforeApproval();
        } catch (e) {
            dispatch(actionAddError(shippingNotReadyError()));
            throw e;
        }
        await requireShippingBeforePayment(dispatch, {requireOfferedAmount: true});
    } finally {
        resetWalletOrderTotal();
    }
}
