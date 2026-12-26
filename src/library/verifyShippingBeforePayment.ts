import {Dispatch} from 'redux';
import {getRefreshedApplicationState} from '@boldcommerce/checkout-frontend-library';
import {actionAddError} from 'src/action';
import {errorSeverities, errorTypes} from 'src/constants';
import {IError, IOrderInitialization, ITotals} from 'src/types';
import {getTotals} from 'src/utils/getTotals';
import {
    getOrderBalanceFromLib,
    getPaymentsFromLib,
    getShippingFromLib,
    getSummaryStateFromLib,
} from 'src/library/applicationState';
import {isShippingLineChangeInFlight} from 'src/library/postShippingLines';
import {isSameShippingAmount, isSameShippingLine} from 'src/utils/shippingLineChoice';

export const SHIPPING_CHECK_POLL_INTERVAL_MS = 100;
export const SHIPPING_CHECK_TIMEOUT_MS = 15000;
// the whole check, including the calls to Bold, must finish within this
export const SHIPPING_CHECK_DEADLINE_MS = 45000;
export const SHIPPING_NOT_READY_MESSAGE = 'We could not confirm the shipping method for your order. Please check it is selected and try again.';

export interface IShippingCheckResult {
    ok: boolean;
    totals?: ITotals;
    // with holdSdkUpdate: sends Bold's total to the payment SDK (the caller does it after its own comparison)
    sendTotalToPaymentSdk?: () => void;
}

export interface IShippingCheckOptions {
    holdSdkUpdate?: boolean;
    // wallet approval: the selected line must also have the same amount as the offered line with its id and code
    requireOfferedAmount?: boolean;
}

/** The error shown to the shopper when shipping can't be confirmed before payment. */
export const shippingNotReadyError = (): IError => ({
    message: SHIPPING_NOT_READY_MESSAGE,
    type: errorTypes.shipping_line,
    field: '',
    severity: errorSeverities.validation,
    sub_type: '',
    address_type: '',
});

const isShippingBusy = (state: IOrderInitialization): boolean =>
    state.isLoading.shippingLines || state.isLoading.shippingPageButton || isShippingLineChangeInFlight();

const hasUsableShippingLine = (state: IOrderInitialization, requireOfferedAmount: boolean): boolean => {
    const {selected_shipping: selected, available_shipping_lines: available} = state.data.application_state.shipping;
    return !!selected && typeof selected.id === 'string' && selected.id !== '' &&
        (available ?? []).some(line => isSameShippingLine(line, selected) && (!requireOfferedAmount || isSameShippingAmount(line.amount, selected.amount)));
};

/**
 * Makes sure shipping is on the order before any payment is taken: waits for a shipping line change that is still
 * running, reads the order from Bold again, and checks that a shipping line which Bold offers is selected (when the
 * order ships). The totals it returns come from that fresh read, so they are what Bold holds now. When it can't
 * confirm, it resolves ok: false with an error shown to the shopper (it times out rather than waiting for ever).
 */
export function verifyShippingBeforePayment(options: IShippingCheckOptions = {}) {
    return async function verifyShippingBeforePaymentThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<IShippingCheckResult> {
        // set when the deadline wins: the check then stops without touching the store, the order or the payment SDK
        let timedOut = false;
        const fail = (deadlineReached = false): IShippingCheckResult => {
            if (timedOut && !deadlineReached) {
                return {ok: false};
            }
            dispatch(actionAddError(shippingNotReadyError()));
            return {ok: false};
        };

        const run = async (): Promise<IShippingCheckResult> => {
            const start = Date.now();
            while (!timedOut && isShippingBusy(getState()) && Date.now() - start < SHIPPING_CHECK_TIMEOUT_MS) {
                await new Promise(resolve => setTimeout(resolve, SHIPPING_CHECK_POLL_INTERVAL_MS));
            }
            if (timedOut || isShippingBusy(getState())) {
                return fail();
            }

            const refreshed = await getRefreshedApplicationState();
            if (timedOut || !refreshed.success) {
                return fail();
            }
            // only the parts the totals and the shipping line need: the address and customer forms stay as the shopper left them
            await dispatch(getShippingFromLib);
            if (timedOut) {
                return {ok: false};
            }
            await dispatch(getSummaryStateFromLib);
            await dispatch(getPaymentsFromLib);
            await dispatch(getOrderBalanceFromLib);

            // a change the shopper started while Bold was being read: don't pay on a mix of old and new
            if (timedOut || isShippingBusy(getState())) {
                return fail();
            }

            const state = getState();
            const requiresShipping = state.data.initial_data.requires_shipping;
            if (requiresShipping && !hasUsableShippingLine(state, !!options.requireOfferedAmount)) {
                return fail();
            }

            const {line_items, payments, taxes, fees, discounts, order_total} = state.data.application_state;
            const totals = getTotals(line_items, payments, taxes, fees, discounts, order_total);
            // the payment SDK keeps its own copy of the total: hand it the one Bold holds now
            const epsBoldPayment = state.appSetting.epsBoldPayment;
            const sendTotalToPaymentSdk = () => {
                if (epsBoldPayment && epsBoldPayment.updateOrderTotal) {
                    epsBoldPayment.updateOrderTotal({order_total});
                }
            };
            if (options.holdSdkUpdate) {
                return {ok: true, totals, sendTotalToPaymentSdk};
            }
            sendTotalToPaymentSdk();
            return {ok: true, totals};
        };

        let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<IShippingCheckResult>(resolve => {
            deadlineTimer = setTimeout(() => {
                timedOut = true;
                resolve(fail(true));
            }, SHIPPING_CHECK_DEADLINE_MS);
        });
        try {
            return await Promise.race([run(), deadline]);
        } finally {
            if (deadlineTimer) {
                clearTimeout(deadlineTimer);
            }
        }
    };
}
