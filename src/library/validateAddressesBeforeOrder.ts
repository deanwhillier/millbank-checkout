import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {Constants} from 'src/constants';
import {actionSetAppStateValid} from 'src/action';
import {areShippingLinesStale, displayDefaultFlashError, markAddressAttempted, clearAddressAttempted, isAddressHeldByBold} from 'src/utils';
import {isShippingLineChangeInFlight, refreshStaleShippingLines, validateBillingAddress, validateShippingAddress} from 'src/library';

const POLL_INTERVAL_MS = 100;
const POST_TIMEOUT_MS = 15000;

export interface IAddressGuardResult {
    ok: boolean;
    revalidated: boolean;
}

function getPendingTypes(state: IOrderInitialization): Array<string> {
    const {addresses} = state.data.application_state;
    const pending: Array<string> = [];
    if (!isAddressHeldByBold(Constants.SHIPPING, addresses.shipping, getShippingAddress())) {
        pending.push(Constants.SHIPPING);
    }
    if (state.appSetting.billingType === Constants.SHIPPING_DIFFERENT && !isAddressHeldByBold(Constants.BILLING, addresses.billing, getBillingAddress())) {
        pending.push(Constants.BILLING);
    }
    return pending;
}

// anything in the store except life field errors, which are checked before the guard and block the order on their own
const hasBlockingErrors = (state: IOrderInitialization): boolean => state.errors.some(error => error.type !== 'life_field');

/**
 * Final guard for Complete order, failing closed: an address edited since Bold last accepted it (its field never
 * blurred, or a post is still in flight) is validated and posted first. Resolves ok: false, with the cause visible
 * (the address errors, the error already shown, or a flash), whenever it can't confirm Bold holds the address.
 */
export async function validateAddressesBeforeOrder(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<IAddressGuardResult> {
    const pending = getPendingTypes(getState());

    const fail = (): IAddressGuardResult => {
        if (!hasBlockingErrors(getState())) {
            displayDefaultFlashError(dispatch);
        }
        return {ok: false, revalidated: true};
    };

    // the shipping lines of an address Bold holds were never fetched (the fetch failed): fetch them again, without a post
    const refreshStaleLines = async (): Promise<boolean> => {
        if (!areShippingLinesStale(getState().data.application_state.addresses.shipping)) {
            return true;
        }
        const refreshed = await dispatch(refreshStaleShippingLines(true) as never) as unknown as boolean;
        const start = Date.now();
        while (refreshed && (getState().isLoading.shippingLines || isShippingLineChangeInFlight()) && Date.now() - start < POST_TIMEOUT_MS) {
            await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
        }
        return refreshed && !getState().isLoading.shippingLines && !isShippingLineChangeInFlight() && !hasBlockingErrors(getState());
    };

    if (pending.length === 0) {
        if (!areShippingLinesStale(getState().data.application_state.addresses.shipping)) {
            return {ok: true, revalidated: false};
        }
        return await refreshStaleLines() ? {ok: true, revalidated: true} : fail();
    }

    const state = getState();
    const {addresses} = state.data.application_state;
    const billingSame = state.appSetting.billingType === Constants.SHIPPING_SAME;
    // the same flags validateAddressOnTrigger resets: validation turning them true again is what starts the post
    pending.forEach(type => {
        markAddressAttempted(type, type === Constants.SHIPPING ? addresses.shipping : addresses.billing);
    });
    if (pending.includes(Constants.SHIPPING)) {
        dispatch(actionSetAppStateValid('batchPostShippingAddress', false));
        if (billingSame) {
            dispatch(actionSetAppStateValid('batchPostBillingAddress', false));
        }
    }
    if (pending.includes(Constants.BILLING)) {
        dispatch(actionSetAppStateValid('batchPostBillingAddress', false));
    }

    if (pending.includes(Constants.SHIPPING)) {
        await dispatch(validateShippingAddress);
        if (billingSame) {
            await dispatch(validateBillingAddress());
        }
    }
    if (pending.includes(Constants.BILLING)) {
        await dispatch(validateBillingAddress());
    }

    // validation that passes sets these flags true; false with no error means it failed without a field error
    const afterValidate = getState();
    const failed = hasBlockingErrors(afterValidate)
        || (pending.includes(Constants.SHIPPING) && !afterValidate.isValid.batchPostShippingAddress)
        || (pending.includes(Constants.BILLING) && !afterValidate.isValid.batchPostBillingAddress);
    if (failed) {
        pending.forEach(type => clearAddressAttempted(type));
        return fail();
    }

    // the batch post runs from the shipping lines hook: wait until Bold holds the address and the lines and taxes are refreshed
    const start = Date.now();
    // also the default shipping line change that the batch response starts (change call, taxes, summary refresh)
    const settled = (): boolean => getPendingTypes(getState()).length === 0 && !getState().isLoading.shippingLines && !isShippingLineChangeInFlight();
    while (!hasBlockingErrors(getState()) && !settled() && Date.now() - start < POST_TIMEOUT_MS) {
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
    }
    if (hasBlockingErrors(getState()) || !settled()) {
        pending.forEach(type => clearAddressAttempted(type));
        return fail();
    }
    // the post went through but its lines fetch failed
    if (!await refreshStaleLines()) {
        return fail();
    }
    return {ok: true, revalidated: true};
}
