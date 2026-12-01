import {renderHook} from '@testing-library/react-hooks';
import {act} from '@testing-library/react';
import {useDebouncedValidateAddress} from 'src/hooks';
import {Constants, debounceConstants} from 'src/constants';
import {validateAddressOnTrigger} from 'src/library';
import {mocked} from 'jest-mock';
import {useDispatch} from 'react-redux';

jest.mock('react-redux');
jest.mock('src/library/validateAddressOnTrigger');
const useDispatchMock = mocked(useDispatch, true);
const validateAddressOnTriggerMock = mocked(validateAddressOnTrigger, true);

describe('Testing hook useDebounceValidateAddress', () => {
    const mockDispatch = jest.fn();
    const thunkMock = jest.fn();

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(global, 'setTimeout');
        useDispatchMock.mockReturnValue(mockDispatch);
        validateAddressOnTriggerMock.mockReturnValue(thunkMock);
    });

    afterEach(() => {
        (setTimeout as unknown as jest.SpyInstance).mockRestore?.();
        jest.resetAllMocks();
        jest.useRealTimers();
    });

    test.each([Constants.SHIPPING, Constants.BILLING])('triggers the %s validation once after the short debounce', (type) => {
        const {result} = renderHook(() => useDebouncedValidateAddress(type));

        act(result.current);
        act(result.current);
        act(result.current);
        expect(mockDispatch).toBeCalledTimes(0);
        jest.runAllTimers();

        expect(validateAddressOnTriggerMock).toHaveBeenCalledTimes(1);
        expect(validateAddressOnTriggerMock).toHaveBeenCalledWith(type);
        expect(mockDispatch).toHaveBeenCalledTimes(1);
        expect(mockDispatch).toHaveBeenCalledWith(thunkMock);
        expect(setTimeout).toBeCalledWith(expect.any(Function), debounceConstants.SHORTER_DEBOUNCE_TIME);
    });
});
