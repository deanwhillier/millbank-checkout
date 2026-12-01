import {mocked} from 'jest-mock';
import {useAppSelector, useGetErrors, useGetFlashErrors, useGetSupportedLanguageData} from 'src/hooks';
import {stateMock} from 'src/mocks';
import {getErrorTerm, getLanguageBlob, isAddressInputField, isAddressLevelError, logError} from 'src/utils';
import {renderHook} from '@testing-library/react-hooks';
import {errorFields, errorSeverities, errorSubTypes, errorTypes} from 'src/constants';
import {IError} from 'src/types';


jest.mock('src/hooks/rootHooks');
jest.mock('src/hooks/useGetSupportedLanguageData');
jest.mock('src/hooks/useGetErrors');
jest.mock('src/utils');
const useAppSelectorMock = mocked(useAppSelector, true);
const useGetSupportedLanguageDataMock = mocked(useGetSupportedLanguageData, true);
const getLanguageBlobMock = mocked(getLanguageBlob, true);
const getErrorTermMock = mocked(getErrorTerm, true);
const useGetErrorsMock = mocked(useGetErrors, true);
const isAddressLevelErrorMock = mocked(isAddressLevelError, true);
const isAddressInputFieldMock = mocked(isAddressInputField, true);
const logErrorMock = mocked(logError, true);

describe('Testing hook useGetFlashErrors', () => {
    const errors: Array<IError> = [{
        message: 'Test message',
        field: errorFields.discounts,
        severity: errorSeverities.critical,
        sub_type: errorSubTypes.public_order_id,
        type: errorTypes.order,
        address_type: ''
    }];

    beforeEach(() => {
        jest.resetAllMocks();
    });

    test('rendering the hook without any errors', () => {
        useGetErrorsMock.mockReturnValueOnce([]);
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);

        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([]);
        expect(getErrorTerm).toHaveBeenCalledTimes(0);
    });


    test('rendering the hook with errors but not flash', () => {
        useGetErrorsMock.mockReturnValueOnce(stateMock.errors);
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);

        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([]);
        expect(getErrorTerm).toHaveBeenCalledTimes(0);
    });

    test('rendering the hook with flash errors', () => {
        useGetErrorsMock.mockReturnValueOnce(errors);
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);
        getErrorTermMock.mockReturnValueOnce('TEST');


        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([{message: 'TEST', error: errors[0]}]);
        expect(getErrorTerm).toHaveBeenCalledTimes(1);
    });

    test('rendering the hook with undefined errors', () => {
        useGetErrorsMock.mockReturnValueOnce(((undefined as unknown) as IError[]));
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);

        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([]);
        expect(getErrorTerm).toHaveBeenCalledTimes(0);
    });

    test('rendering the hook with a message but empty field', () => {
        const localErrors: Array<IError> = [{
            message: 'Test message',
            field: '',
            severity: '',
            sub_type: '',
            type: '',
            address_type: ''
        }];

        useGetErrorsMock.mockReturnValueOnce(localErrors);
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);

        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([{message: 'Test message', error: localErrors[0]}]);
        expect(getErrorTerm).toHaveBeenCalledTimes(0);
    });

    test('rendering the hook with life element errors', () => {
        const lifeElementErrors: Array<IError> = [{
            message: 'The checkbox is Required.',
            field: 'test_meta_data_field',
            severity: 'validation',
            sub_type: '123456',
            type: 'life_field',
            address_type: ''
        }];
        useGetErrorsMock.mockReturnValueOnce(lifeElementErrors);
        useAppSelectorMock.mockReturnValueOnce(stateMock.appSetting.languageIso);
        useGetSupportedLanguageDataMock.mockReturnValueOnce(stateMock.data.initial_data.supported_languages[0]);
        getLanguageBlobMock.mockReturnValueOnce(null);

        const {result} = renderHook(() => useGetFlashErrors());
        expect(result.current).toStrictEqual([{message: 'The checkbox is Required.', error: lifeElementErrors[0]}]);
        expect(getErrorTerm).toHaveBeenCalledTimes(0);
    });

    describe('address-level errors (Bold address override, field "address")', () => {
        const overrideMessage = 'We couldn\'t find this street address.';
        const addressError = (addressType: string): IError => ({
            message: overrideMessage,
            field: 'address',
            severity: errorSeverities.validation,
            sub_type: '',
            type: errorTypes.validation,
            address_type: addressType,
        });

        beforeEach(() => {
            useAppSelectorMock.mockReturnValue(stateMock.appSetting.languageIso);
            useGetSupportedLanguageDataMock.mockReturnValue(stateMock.data.initial_data.supported_languages[0]);
            getLanguageBlobMock.mockReturnValue(null);
            isAddressLevelErrorMock.mockReturnValue(true);
            isAddressInputFieldMock.mockReturnValue(false);
        });

        test('with no address type it is flashed with Bold\'s message as is', () => {
            useGetErrorsMock.mockReturnValue([addressError('')]);
            const {result} = renderHook(() => useGetFlashErrors());
            expect(result.current).toStrictEqual([{message: overrideMessage, error: addressError('')}]);
        });

        test('L2: a field-less error with an address type still flashes, as before', () => {
            const fieldless = {...addressError('shipping'), field: ''};
            useGetErrorsMock.mockReturnValue([fieldless]);
            const {result} = renderHook(() => useGetFlashErrors());
            expect(result.current).toStrictEqual([{message: overrideMessage, error: fieldless}]);
        });

        test('with an address type it is left to the street field: not flashed twice and not logged as unhandled', () => {
            useGetErrorsMock.mockReturnValue([addressError('shipping')]);
            const {result} = renderHook(() => useGetFlashErrors());
            expect(result.current).toStrictEqual([]);
            expect(logErrorMock).not.toHaveBeenCalled();
        });
    });

});
