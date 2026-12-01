import {
    useCallApiAtOnEvents,
    useDebounceCustomerField,
    useGetAddressDataField,
    useGetAddressFieldInputData,
    useGetAddressPostalCodeAndProvinceData,
    useGetErrorByField
} from 'src/hooks';
import {Constants, debounceConstants} from 'src/constants';
import {renderHook} from '@testing-library/react-hooks';
import {mocked} from 'jest-mock';
import {getTerm} from 'src/utils';
import {IAddressPostalCodeAndProvinceDataProps} from 'src/types';
import {DebouncedState} from 'use-debounce/lib/useDebouncedCallback';

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    useDispatch: () => mockDispatch
}));

jest.mock('src/utils/getTerm');
jest.mock('src/hooks/useCallApiAtOnEvents');
jest.mock('src/hooks/useGetErrorByField');
jest.mock('src/hooks/useGetAddressPostalCodeAndProvinceData');
jest.mock('src/hooks/useGetAddressData');
jest.mock('src/hooks/useDebounceCustomerField');
const getTermMock = mocked(getTerm, true);
const useCallApiAtOnEventsMock = mocked(useCallApiAtOnEvents, true);
const useGetErrorByFieldMock = mocked(useGetErrorByField, true);
const useGetAddressPostalCodeAndProvinceDataMock = mocked(useGetAddressPostalCodeAndProvinceData, true);
const useGetAddressDataFieldMock = mocked(useGetAddressDataField, true);

describe('Testing hook useGetAddressFieldInputData', () => {
    const debounceMock = jest.fn();
    const type = Constants.SHIPPING;
    const field = Constants.ADDRESS_FIRST_NAME;
    const placeholder = Constants.ADDRESS_FIRST_NAME;
    const getTermValue = 'test-value';
    const target ={
        target: {
            value: '',
            selectedIndex: 0,
            0: {
                text: 'test'
            }
        }
    };
    const debounceGuestCustomerMock = function() {} as DebouncedState<() => void>

    beforeEach(() => {
        jest.useFakeTimers();
        jest.resetAllMocks();
        getTermMock.mockReturnValue(getTermValue);
        useGetAddressDataFieldMock.mockReturnValue(getTermValue);
        useGetAddressPostalCodeAndProvinceDataMock.mockReturnValue({showPostalCode: false} as IAddressPostalCodeAndProvinceDataProps);
        useCallApiAtOnEventsMock.mockReturnValue(false);
        useGetErrorByFieldMock.mockReturnValue('');
        debounceConstants.debouncedGuestCustomerFunction = debounceGuestCustomerMock;
    });

    afterEach(() => {
        jest.runAllTimers();
        jest.useRealTimers();
    });

    const hookData = [
        {type: Constants.SHIPPING, field: Constants.ADDRESS_FIRST_NAME, placeholder: Constants.ADDRESS_FIRST_NAME, debounce: debounceMock, dispatchCalls: 2},
        {type: Constants.SHIPPING, field: Constants.ADDRESS_LAST_NAME, placeholder: Constants.ADDRESS_LAST_NAME, debounce: debounceMock, dispatchCalls: 2},
        {type: Constants.SHIPPING, field: Constants.ADDRESS_POSTAL_CODE, placeholder: Constants.ADDRESS_POSTAL_CODE, debounce: debounceMock, dispatchCalls: 1},
    ];

    test.each(hookData)(
        'rendering the hook properly ($type, $field, $showField)',
        ({type, field, debounce, placeholder, dispatchCalls}) => {
            const {result} = renderHook(() => useGetAddressFieldInputData(type, field, debounce, placeholder));
            expect(result.current.placeholder).toStrictEqual(getTermValue);
            expect(result.current.id).toStrictEqual(type+'-address__'+field);
            expect(result.current.name).toStrictEqual(field);
            expect(result.current.value).toStrictEqual(getTermValue);
            expect(result.current.errorMessage).toStrictEqual('');

            expect(mockDispatch).toBeCalledTimes(0);
            result.current.handleChange(target);
            expect(mockDispatch).toBeCalledTimes(dispatchCalls);
            expect(debounceMock).toBeCalledTimes(0);
        });

    test('rendering the hook with error', () => {
        useGetErrorByFieldMock.mockReturnValueOnce('error');

        const {result} = renderHook(() => useGetAddressFieldInputData(type, field, debounceMock,placeholder));
        expect(result.current.placeholder).toStrictEqual(getTermValue);
        expect(result.current.id).toStrictEqual(type+'-address__'+field);
        expect(result.current.name).toStrictEqual(field);
        expect(result.current.value).toStrictEqual(getTermValue);
        expect(result.current.errorMessage).toStrictEqual('error');

        expect(mockDispatch).toBeCalledTimes(0);
        result.current.handleChange(target);
        expect(mockDispatch).toBeCalledTimes(3);
        expect(debounceMock).toBeCalledTimes(0);
    });

    test('rendering the hook with callApi', () => {
        useCallApiAtOnEventsMock.mockReturnValueOnce(true);

        const {result} = renderHook(() => useGetAddressFieldInputData(type, field, debounceMock, placeholder));
        expect(result.current.placeholder).toStrictEqual(getTermValue);
        expect(result.current.id).toStrictEqual(type+'-address__'+field);
        expect(result.current.name).toStrictEqual(field);
        expect(result.current.value).toStrictEqual(getTermValue);
        expect(result.current.errorMessage).toStrictEqual('');

        expect(mockDispatch).toBeCalledTimes(0);
        result.current.handleChange(target);
        expect(mockDispatch).toBeCalledTimes(2);
        // typing never triggers validation by itself
        jest.runAllTimers();
        expect(debounceMock).toBeCalledTimes(0);
    });

    test('blur triggers the validation', () => {
        useCallApiAtOnEventsMock.mockReturnValue(true);
        const {result} = renderHook(() => useGetAddressFieldInputData(type, field, debounceMock, placeholder));
        result.current.handleBlur?.();
        expect(debounceMock).toBeCalledTimes(1);
    });

    test('blur does nothing when api calls on events are off', () => {
        useCallApiAtOnEventsMock.mockReturnValue(false);
        const {result} = renderHook(() => useGetAddressFieldInputData(type, field, debounceMock, placeholder));
        result.current.handleBlur?.();
        expect(debounceMock).toBeCalledTimes(0);
    });

    test('an autofill burst (two fields changed in one tick) triggers once', () => {
        useCallApiAtOnEventsMock.mockReturnValue(true);
        const first = renderHook(() => useGetAddressFieldInputData(type, Constants.ADDRESS_ADDRESS_1, debounceMock, placeholder));
        const second = renderHook(() => useGetAddressFieldInputData(type, Constants.ADDRESS_CITY, debounceMock, placeholder));
        first.result.current.handleChange({target: {value: 'a', name: Constants.ADDRESS_ADDRESS_1}});
        second.result.current.handleChange({target: {value: 'b', name: Constants.ADDRESS_CITY}});
        expect(debounceMock).toBeCalledTimes(0);
        jest.runAllTimers();
        expect(debounceMock).toBeCalledTimes(1);
    });

    test('changes to a single field in a tick do not trigger', () => {
        useCallApiAtOnEventsMock.mockReturnValue(true);
        const {result} = renderHook(() => useGetAddressFieldInputData(type, Constants.ADDRESS_ADDRESS_1, debounceMock, placeholder));
        result.current.handleChange({target: {value: 'a', name: Constants.ADDRESS_ADDRESS_1}});
        result.current.handleChange({target: {value: 'ab', name: Constants.ADDRESS_ADDRESS_1}});
        jest.runAllTimers();
        expect(debounceMock).toBeCalledTimes(0);
    });

});
