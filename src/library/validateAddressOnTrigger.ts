import {Dispatch} from 'redux';
import {IOrderInitialization} from 'src/types';
import {getBillingAddress, getShippingAddress} from '@boldcommerce/checkout-frontend-library';
import {Constants} from 'src/constants';
import {actionRemoveErrorByAddressType, actionSetAppStateValid, actionSetLoader, actionUpdateBillingAsShipping} from 'src/action';
import {areShippingLinesStale, clearAddressRejected, isAddressComplete, isAddressHeldByBold, markAddressAttempted, wasAddressAttempted, wasAddressRejected} from 'src/utils';
import {refreshStaleShippingLines, validateBillingAddress, validateShippingAddress} from 'src/library';

/**
 * Runs the address validation for one address type, but only when it is worth it: the address is complete, it has not
 * already been sent for validation as-is, and it is not already the address Bold holds (unless the last validation was rejected: then the error is cleared without a new validation).
 */
export function validateAddressOnTrigger(type: string) {
    return async function validateAddressOnTriggerThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<void> {
        const state = getState();
        const address = state.data.application_state.addresses[type === Constants.SHIPPING ? 'shipping' : 'billing'];
        const libraryAddress = type === Constants.SHIPPING ? getShippingAddress() : getBillingAddress();

        if (!isAddressComplete(address, state.data.initial_data.country_info)) {
            return;
        }
        // Bold holds the address but its shipping lines fetch failed: fetch the lines again (no address post)
        if (type === Constants.SHIPPING && !wasAddressRejected(type) && areShippingLinesStale(address)
            && isAddressHeldByBold(type, address, libraryAddress)) {
            await dispatch(refreshStaleShippingLines());
            return;
        }
        if (wasAddressAttempted(type, address)) {
            return;
        }
        if (isAddressHeldByBold(type, address, libraryAddress)) {
            if (!wasAddressRejected(type)) {
                return;
            }
            // Corrected back to the address Bold already accepted: clear the error and mark it valid. Nothing is
            // posted, so none of the loader or batch flags are touched (nothing would turn them off again).
            markAddressAttempted(type, address);
            clearAddressRejected(type);
            dispatch(actionRemoveErrorByAddressType(type));
            if (type === Constants.SHIPPING) {
                dispatch(actionSetAppStateValid('shippingAddress', true));
                dispatch(actionSetAppStateValid('updatedShippingAddress', true));
                if (state.appSetting.billingType === Constants.SHIPPING_SAME) {
                    // the rejected attempt copied its address into billing; put the corrected one back (no post)
                    dispatch(actionUpdateBillingAsShipping(address));
                }
            } else if (type === Constants.BILLING) {
                dispatch(actionSetAppStateValid('billingAddress', true));
            }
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
