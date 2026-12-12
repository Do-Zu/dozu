import validator from '@/core/validations/validator';
import {
    addConnectionSchema,
    patchConnectionSchema,
    selectionSchema,
    testConnectionSchema,
} from '@/dtos/ai/connection.dto';

export const validateTestConnection = () => validator.validate({ selector: 'body', schema: testConnectionSchema });
export const validateAddConnection = () => validator.validate({ selector: 'body', schema: addConnectionSchema });
export const validatePatchConnection = () => validator.validate({ selector: 'body', schema: patchConnectionSchema });
export const validateSelection = () => validator.validate({ selector: 'body', schema: selectionSchema });
