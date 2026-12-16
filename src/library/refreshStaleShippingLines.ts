import {Dispatch} from 'redux';
import {getShippingAddress, getShippingLines, httpStatusCode, IApiReturnObject} from '@boldcommerce/checkout-frontend-library';
import {IOrderInitialization} from 'src/types';
import {API_RETRY, Constants} from 'src/constants';
import {actionSetLoader} from 'src/action';
import {
    areShippingLinesStale,
    countShippingLinesRefreshAttempt,
    handleErrorIfNeeded,
    isAddressHeldByBold,
    markShippingLinesFetched,
} from 'src/utils';
import {generateTaxes, getSummaryStateFromLib, setDefaultShippingLine, setShippingLineAsValid, validateShippingLine} from 'src/library';
import {markWalletOrderTotalStale} from 'src/eps/walletOrderTotal';

// How many times blur and field triggers retry the shipping lines for one address. Complete order always gets one more try.
export const SHIPPING_LINES_REFRESH_MAX_ATTEMPTS = 3;

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Fetches the shipping lines again, without posting the address, when Bold holds the shipping address but the lines
 * were not fetched for it (the fetch failed). Resolves true when there is nothing to do or the lines are fresh now.
 * Resolves false when it could not refresh: the attempts for this address are used up (unless `force`) or the fetch failed.
 */
export function refreshStaleShippingLines(force = false) {
    return function refreshStaleShippingLinesThunk(dispatch: Dispatch, getState: () => IOrderInitialization): Promise<boolean> {
        if (refreshInFlight) {
            const joined = refreshInFlight;
            if (!force) {
                return joined;
            }
            // Complete order: when the refresh it joined fails, it makes its own try (that one has finished, so nothing is joined again)
            return joined.then(refreshed => refreshed ? true : dispatch(refreshStaleShippingLines(true) as never) as unknown as Promise<boolean>);
        }
        const state = getState();
        const address = state.data.application_state.addresses.shipping;
        if (!state.data.initial_data.requires_shipping || !areShippingLinesStale(address)
            || !isAddressHeldByBold(Constants.SHIPPING, address, getShippingAddress())) {
            return Promise.resolve(true);
        }
        if (countShippingLinesRefreshAttempt(address) > SHIPPING_LINES_REFRESH_MAX_ATTEMPTS && !force) {
            return Promise.resolve(false);
        }

        const run = async (): Promise<boolean> => {
            // the loader keeps the payment steps waiting (isLoading.shippingLines) until this settles
            dispatch(actionSetLoader('shippingLines', true));
            try {
                // A failed fetch (also a 5xx) only means "not refreshed": it never shows the fatal screen, because the shopper can still
                // go on and Complete order fails with a message when the lines can't be confirmed. Only an expired session is
                // handled as everywhere else (the session expired page); its throw is caught below.
                const response: IApiReturnObject = await getShippingLines(API_RETRY);
                if (!response.success) {
                    if (response.error?.status === httpStatusCode.UNAUTHORIZED) {
                        handleErrorIfNeeded(response, dispatch, getState);
                    }
                    return false;
                }
                markShippingLinesFetched(address);
                markWalletOrderTotalStale();
                await dispatch(generateTaxes);
                dispatch(setDefaultShippingLine);
                dispatch(setShippingLineAsValid);
                await dispatch(validateShippingLine);
                await dispatch(getSummaryStateFromLib);
                return true;
            } catch (e) {
                return false;
            } finally {
                dispatch(actionSetLoader('shippingLines', false));
                refreshInFlight = null;
            }
        };
        refreshInFlight = run();
        return refreshInFlight;
    };
}
