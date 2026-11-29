import {Constants} from 'src/constants';
import {getCheckoutUrl, logError} from 'src/utils';

export const ORDER_COMPLETE_ENDPOINT = '/api/checkout/complete';
export const ORDER_COMPLETE_TIMEOUT_MS = 5000;

// once per page load; a reload resets it (the endpoint is idempotent across reloads)
let notified = false;

export function resetOrderCompleteNotification(): void {
    notified = false;
}

export function getThankYouUrl(publicOrderId?: string): string {
    const base = getCheckoutUrl(Constants.THANK_YOU_ROUTE);
    return publicOrderId ? `${base}?public_order_id=${encodeURIComponent(publicOrderId)}` : base;
}

type Outcome = {ok: true} | {ok: false, retryable: boolean, status: number | string};

async function postOnce(publicOrderId: string): Promise<Outcome> {
    // read at call time: the token is tied to the storefront session
    const token = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
    const headers: Record<string, string> = {'Content-Type': 'application/json'};
    if (token) {
        headers['X-CSRF-TOKEN'] = token;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ORDER_COMPLETE_TIMEOUT_MS);
    try {
        const response = await fetch(ORDER_COMPLETE_ENDPOINT, {
            method: 'POST',
            headers,
            credentials: 'same-origin',
            keepalive: true,
            body: JSON.stringify({public_order_id: publicOrderId}),
            signal: controller.signal,
        });
        if (response.status >= 200 && response.status < 300) {
            // success is a JSON body with ok === true; anything else (HTML after a redirect, empty, malformed)
            // is a failure with no retry. The read stays under the same timeout; the body is never logged.
            try {
                const body = await response.json();
                if (body && body.ok === true) {
                    return {ok: true};
                }
            } catch (e) {
                // fall through to the failure below
            }
            return {ok: false, retryable: !!controller.signal.aborted, status: controller.signal.aborted ? 'timeout' : response.status};
        }
        return {ok: false, retryable: response.status >= 500, status: response.status};
    } catch (e) {
        return {ok: false, retryable: true, status: controller.signal.aborted ? 'timeout' : 'network'};
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Tells the storefront the order is complete so it clears the cart and checkout session.
 * Sends public_order_id only. Never throws. Success is a 2xx with a JSON body `ok: true`. Anything else (after one retry for network error,
 * timeout or 5xx) falls back to a reload of the thank-you route, which clears server-side.
 */
export async function notifyOrderComplete(publicOrderId?: string): Promise<void> {
    if (!publicOrderId || notified) {
        return;
    }
    notified = true;

    let outcome = await postOnce(publicOrderId);
    if (!outcome.ok && outcome.retryable) {
        outcome = await postOnce(publicOrderId);
    }
    if (outcome.ok) {
        return;
    }

    // order id and HTTP status only
    logError(new Error('Order complete notification failed'), [{
        section: 'orderComplete',
        values: {public_order_id: publicOrderId, status: outcome.status},
    }]);
    window.location.replace(getThankYouUrl(publicOrderId));
}
