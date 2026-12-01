import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {Constants} from 'src/constants';
import {compareAddresses} from 'src/utils';
import {validateBillingAddress, validateShippingAddress} from 'src/library';

const POLL_INTERVAL_MS = 100;
const POST_TIMEOUT_MS = 15000;

function getPendingTypes(state: IOrderInitialization): Array<string> {
    const {addresses} = state.data.application_state;
    const pending: Array<string> = [];
    if (!compareAddresses(addresses.shipping, getShippingAddress())) {
        pending.push(Constants.SHIPPING);
    }
    if (state.appSetting.billingType === Constants.SHIPPING_DIFFERENT && !compareAddresses(addresses.billing, getBillingAddress())) {
        pending.push(Constants.BILLING);
    }
    return pending;
}

function hasAddressErrors(state: IOrderInitialization): boolean {
    return state.errors.some(error => error.address_type === Constants.SHIPPING || error.address_type === Constants.BILLING);
}

/**
 * Final guard for Complete order: an address edited since Bold last accepted it (its field never blurred, or a post is
 * still in flight) is validated first. Resolves false, leaving the address errors in the store, when it fails.
 */
export async function validateAddressesBeforeOrder(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<boolean> {
    const pending = getPendingTypes(getState());
    if (pending.length === 0) {
        return true;
    }

    if (pending.includes(Constants.SHIPPING)) {
        await dispatch(validateShippingAddress);
        if (getState().appSetting.billingType === Constants.SHIPPING_SAME) {
            await dispatch(validateBillingAddress());
        }
    }
    if (pending.includes(Constants.BILLING)) {
        await dispatch(validateBillingAddress());
    }

    // validation passing starts the batch post in the shipping lines hook: wait for Bold to hold the new address
    const start = Date.now();
    while (!hasAddressErrors(getState()) && getPendingTypes(getState()).length > 0 && Date.now() - start < POST_TIMEOUT_MS) {
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
    }
    return !hasAddressErrors(getState());
}
