import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {Constants} from 'src/constants';
import {actionSetAppStateValid, actionSetLoader} from 'src/action';
import {isAddressComplete, isAddressHeldByBold, markAddressAttempted, wasAddressAttempted, wasAddressRejected} from 'src/utils';
import {validateBillingAddress, validateShippingAddress} from 'src/library';

/**
 * Runs the address validation for one address type, but only when it is worth it: the address is complete, it has not
 * already been sent for validation as-is, and it is not already the address Bold holds (unless the last validation was rejected, so a correction back to the held
 * address still clears the error).
 */
export function validateAddressOnTrigger(type: string) {
    return async function validateAddressOnTriggerThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<void> {
        const state = getState();
        const address = state.data.application_state.addresses[type === Constants.SHIPPING ? 'shipping' : 'billing'];
        const libraryAddress = type === Constants.SHIPPING ? getShippingAddress() : getBillingAddress();

        if (!isAddressComplete(address, state.data.initial_data.country_info)
            || wasAddressAttempted(type, address)
            || (isAddressHeldByBold(type, address, libraryAddress) && !wasAddressRejected(type))) {
            return;
        }
        // marked before the call so a second trigger while this one is in flight does nothing
        markAddressAttempted(type, address);

        const billingType = state.appSetting.billingType;
        if (type === Constants.SHIPPING) {
            dispatch(actionSetAppStateValid('shippingAddress', true));
            dispatch(actionSetLoader('shippingLines', true));
            dispatch(actionSetAppStateValid('batchPostShippingAddress', false));
            if (billingType === Constants.SHIPPING_SAME) {
                dispatch(actionSetAppStateValid('batchPostBillingAddress', false));
            }
            await dispatch(validateShippingAddress);
            if (billingType === Constants.SHIPPING_SAME) {
                await dispatch(validateBillingAddress());
            }
        } else if (type === Constants.BILLING) {
            dispatch(actionSetAppStateValid('batchPostBillingAddress', false));
            await dispatch(validateBillingAddress());
        }
    };
}
