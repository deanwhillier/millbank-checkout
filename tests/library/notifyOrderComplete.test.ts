import {logError} from 'src/utils';
import {
    getThankYouUrl,
    notifyOrderComplete,
    ORDER_COMPLETE_ENDPOINT,
    ORDER_COMPLETE_TIMEOUT_MS,
    resetOrderCompleteNotification,
} from 'src/library/notifyOrderComplete';

jest.mock('src/utils/bugReporter');

describe('notifyOrderComplete', () => {
    const id = 'abc123';
    const thankYou = `/shopify/test/experience/thank_you?public_order_id=${id}`;
    const originalLocation = window.location;
    const replace = jest.fn();
    const fetchMock = jest.fn();
    const respond = (status: number, body: unknown = {ok: true, data: {cleared: true}}) =>
        Promise.resolve({status, json: () => Promise.resolve(body)} as unknown as Response);
    const respondRaw = (status: number, json: () => Promise<unknown>, extra = {}) =>
        Promise.resolve({status, json, ...extra} as unknown as Response);

    beforeEach(() => {
        jest.resetAllMocks();
        resetOrderCompleteNotification();
        window.shopAlias = 'test';
        window.platformType = 'shopify';
        Object.defineProperty(window, 'location', {configurable: true, value: {replace}});
        (global as {fetch: unknown}).fetch = fetchMock;
        document.head.innerHTML = '<meta name="csrf-token" content="tok1">';
    });

    afterEach(() => {
        Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
        jest.useRealTimers();
    });

    test('2xx: one POST, no reload, no error log', async () => {
        fetchMock.mockReturnValue(respond(200));
        await notifyOrderComplete(id);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(ORDER_COMPLETE_ENDPOINT);
        expect(init.method).toBe('POST');
        expect(init.credentials).toBe('same-origin');
        expect(init.keepalive).toBe(true);
        expect(init.headers).toEqual({'Content-Type': 'application/json', 'X-CSRF-TOKEN': 'tok1'});
        expect(JSON.parse(init.body)).toEqual({public_order_id: id});
        expect(replace).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
    });

    test('2xx {ok:true, cleared:false}: no reload', async () => {
        fetchMock.mockReturnValue(respond(200, {ok: true, data: {cleared: false}}));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(replace).not.toHaveBeenCalled();
    });

    test.each([
        ['{ok:false}', () => Promise.resolve({ok: false})],
        ['ok is not boolean true', () => Promise.resolve({ok: 'true'})],
        ['null body', () => Promise.resolve(null)],
        ['non-JSON / HTML', () => Promise.reject(new SyntaxError('Unexpected token <'))],
        ['empty body', () => Promise.reject(new SyntaxError('Unexpected end of JSON input'))],
    ])('2xx with %s: reloads once, no retry', async (_name, json) => {
        fetchMock.mockReturnValue(respondRaw(200, json));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith(thankYou);
        expect(logError).toHaveBeenCalledWith(expect.any(Error), [{section: 'orderComplete', values: {public_order_id: id, status: 200}}]);
    });

    test('redirect-followed 200 HTML: reloads once, no retry', async () => {
        fetchMock.mockReturnValue(respondRaw(200, () => Promise.reject(new SyntaxError('Unexpected token <')), {redirected: true}));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledTimes(1);
    });

    test('2xx body that never arrives is bounded by the timeout', async () => {
        jest.useFakeTimers();
        fetchMock.mockImplementation((_url: string, init: RequestInit) => Promise.resolve({
            status: 200,
            json: () => new Promise((_res, rej) => init.signal?.addEventListener('abort', () => rej(new Error('aborted')))),
        }));
        const done = notifyOrderComplete(id);
        for (let i = 0; i < 2; i++) {
            for (let j = 0; j < 4; j++) { await Promise.resolve(); }
            jest.advanceTimersByTime(ORDER_COMPLETE_TIMEOUT_MS);
            for (let j = 0; j < 4; j++) { await Promise.resolve(); }
        }
        await done;
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(replace).toHaveBeenCalledTimes(1);
    });

    test('csrf token is read at call time', async () => {
        fetchMock.mockReturnValue(respond(200));
        document.head.innerHTML = '<meta name="csrf-token" content="rotated">';
        await notifyOrderComplete(id);
        expect(fetchMock.mock.calls[0][1].headers['X-CSRF-TOKEN']).toBe('rotated');
    });

    test('no csrf meta: header omitted', async () => {
        document.head.innerHTML = '';
        fetchMock.mockReturnValue(respond(200));
        await notifyOrderComplete(id);
        expect(fetchMock.mock.calls[0][1].headers).toEqual({'Content-Type': 'application/json'});
    });

    test('body holds the order id only', async () => {
        fetchMock.mockReturnValue(respond(200));
        await notifyOrderComplete(id);
        expect(Object.keys(JSON.parse(fetchMock.mock.calls[0][1].body))).toEqual(['public_order_id']);
    });

    test.each([500, 502, 503])('%s: retries once then reloads', async (status) => {
        fetchMock.mockReturnValue(respond(status));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith(thankYou);
    });

    test('5xx then 2xx on retry: no reload', async () => {
        fetchMock.mockReturnValueOnce(respond(503)).mockReturnValueOnce(respond(200));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(replace).not.toHaveBeenCalled();
    });

    test('network error: retries once then reloads', async () => {
        fetchMock.mockReturnValue(Promise.reject(new TypeError('Failed to fetch')));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(replace).toHaveBeenCalledWith(thankYou);
    });

    test.each([400, 403, 404, 409, 419, 422])('%s: reloads straight away, no retry', async (status) => {
        fetchMock.mockReturnValue(respond(status));
        await notifyOrderComplete(id);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith(thankYou);
    });

    test('timeout aborts the request, retries once, then reloads', async () => {
        jest.useFakeTimers();
        fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }));
        const done = notifyOrderComplete(id);
        for (let i = 0; i < 2; i++) {
            await Promise.resolve();
            jest.advanceTimersByTime(ORDER_COMPLETE_TIMEOUT_MS);
            await Promise.resolve();
            await Promise.resolve();
        }
        await done;
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(replace).toHaveBeenCalledWith(thankYou);
        expect(logError).toHaveBeenCalledWith(expect.any(Error), [{section: 'orderComplete', values: {public_order_id: id, status: 'timeout'}}]);
    });

    test('failure logs order id and status only', async () => {
        fetchMock.mockReturnValue(respond(409));
        await notifyOrderComplete(id);
        expect(logError).toHaveBeenCalledTimes(1);
        expect(logError).toHaveBeenCalledWith(expect.any(Error), [{section: 'orderComplete', values: {public_order_id: id, status: 409}}]);
    });

    test('once per page load: second call does nothing', async () => {
        fetchMock.mockReturnValue(respond(200));
        await notifyOrderComplete(id);
        await notifyOrderComplete(id);
        await notifyOrderComplete('other');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('no order id: no call, no reload', async () => {
        await notifyOrderComplete(undefined);
        await notifyOrderComplete('');
        expect(fetchMock).not.toHaveBeenCalled();
        expect(replace).not.toHaveBeenCalled();
    });

    test('getThankYouUrl', () => {
        expect(getThankYouUrl(id)).toBe(thankYou);
        expect(getThankYouUrl()).toBe('/shopify/test/experience/thank_you');
    });
});
