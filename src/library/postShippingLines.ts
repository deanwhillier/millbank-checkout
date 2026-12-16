import {Dispatch} from 'redux';
import {changeShippingLineWithCode, IShipping, IApiReturnObject, getShipping} from '@boldcommerce/checkout-frontend-library';
import {IOrderInitialization} from 'src/types';
import {handleErrorIfNeeded, isObjectEquals} from 'src/utils';
import {generateTaxes, getShippingFromLib, getSummaryStateFromLib} from 'src/library';
import {actionSetLoaderAndDisableButton} from 'src/action';
import {API_RETRY} from 'src/constants';
import {markWalletOrderTotalStale} from 'src/eps/walletOrderTotal';

// Shipping line changes still running (the change call, taxes, summary refresh). The Complete order address guard and the
// shipping check before payment wait on this.
const NO_SHIPPING_LINE_CHANGES = 0;
let shippingLineChangesInFlight = NO_SHIPPING_LINE_CHANGES;
// A pick the shopper made that its debounced post has not started yet: the loader stays on until that post has run.
let shippingLinePickPending = false;

export function isShippingLineChangeInFlight(): boolean {
    return shippingLineChangesInFlight > NO_SHIPPING_LINE_CHANGES;
}

export function markShippingLinePickPending(): void {
    shippingLinePickPending = true;
}

export async function postShippingLines(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<void> {
    // this post takes the pick the page holds now
    shippingLinePickPending = false;
    const previousShipping: IShipping = getShipping();
    const {data: {application_state: {shipping: {selected_shipping}}}} = getState();
    const {data: {initial_data: {general_settings: {checkout_process:{tax_shipping}}}}} =  getState();
    const {appSetting: {epsBoldPayment}} =  getState();
    const currentShipping = selected_shipping;

    if (!isObjectEquals(previousShipping.selected_shipping, currentShipping) && typeof currentShipping.id === 'string') {
        shippingLineChangesInFlight++;
        let settled = false;
        // the shipping change is part of the order until it lands: the page, the wallets and the payment frame wait on this loader
        dispatch(actionSetLoaderAndDisableButton('shippingPageButton', true));
        try {
            const response: IApiReturnObject = await changeShippingLineWithCode(currentShipping.id, currentShipping.code, API_RETRY);
            handleErrorIfNeeded(response, dispatch, getState);
            if (response.success) {
                // the page changed the total: an amount a wallet sheet was shown earlier is stale
                markWalletOrderTotalStale();
                if (tax_shipping && currentShipping.amount !== 0) {
                    await dispatch(generateTaxes);
                }
            } else {
                // Bold kept its own line: show that one instead of the line the shopper picked
                await dispatch(getShippingFromLib);
            }
            await dispatch(getSummaryStateFromLib);
            if (epsBoldPayment && epsBoldPayment.updateOrderTotal) {
                const {application_state: appState} = getState().data;
                epsBoldPayment.updateOrderTotal({order_total: appState.order_total});
            }
            settled = true;
        } finally {
            shippingLineChangesInFlight--;
            // The loader stays on while another change runs or a newer pick waits for its debounced post (that post
            // clears it). A change that threw always releases it, so the page is never left locked.
            if (shippingLineChangesInFlight === NO_SHIPPING_LINE_CHANGES && (!settled || !shippingLinePickPending)) {
                // the page and the library may disagree (out-of-order answers): show what the library holds, compared by id only
                if (settled && getState().data.application_state.shipping.selected_shipping?.id !== getShipping().selected_shipping?.id) {
                    await dispatch(getShippingFromLib);
                }
                dispatch(actionSetLoaderAndDisableButton('shippingPageButton', false));
            }
        }
        return;
    }

    if (shippingLineChangesInFlight === NO_SHIPPING_LINE_CHANGES) {
        dispatch(actionSetLoaderAndDisableButton('shippingPageButton' , false));
    }
}
