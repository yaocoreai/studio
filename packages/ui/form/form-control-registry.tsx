import { lazyFormControl } from './lazy-control'
import { builtinAgentValues } from './agent-values'
import type {
  BuiltinFormFieldType,
  FormControlComponent,
  FormControlRegistration,
  FormControlRegistry,
} from './types'
import { defineAppFormRegistration } from './registry'
import FormCascaderControl from './cascader'
import FormCheckboxControl from './checkbox'
import FormColorPickerControl from './color-picker'
import FormDatePickerControl from './date-picker'
import FormDateRangePickerControl from './date-range-picker'
import FormDateTimePickerControl from './datetime-picker'
import FormDateTimeRangePickerControl from './datetime-range-picker'
import FormTimePickerControl from './time-picker'
import FormTimeRangePickerControl from './time-range-picker'
import FormDividerControl from './divider'
import FormInputControl from './input'
import FormPasswordControl from './password'
import FormNumberControl from './number'
import FormNumberRangeControl from './number-range'
import FormRadioControl from './radio'
import FormSelectControl from './select'
import FormAutocompleteControl from './autocomplete'
import FormTreeSelectControl from './tree-select'
import FormSliderControl from './slider'
import FormSliderRangeControl from './slider-range'
import FormStepGroupControl from './step-group'
import FormSwitchControl from './switch'
import FormTagGroupControl from './tag-group'
import FormTabGroupControl from './tab-group'
import FormTextareaControl from './textarea'
import FormHeadingControl from './heading'
import FormHiddenControl from './hidden'
import FormAlertControl from './alert'
import FormDisplayControl from './display'
import FormUploadControl from './upload'
import FormObjectControl from './object'
import FormArrayControl from './array'
import FormTreeControl from './tree'

const SourceEditor = lazyFormControl(async () => (await import('./source-editor')).default)
function registerValue(
  type: BuiltinFormFieldType,
  component: FormControlComponent,
  agentDescription?: string,
): FormControlRegistration {
  return { component, agentValue: builtinAgentValues[type] ?? (() => false), agentDescription }
}

export const builtinFormControls: Required<Pick<FormControlRegistry, BuiltinFormFieldType>> = {
  // Display controls.
  heading: registerValue('heading', FormHeadingControl),
  divider: registerValue('divider', FormDividerControl),
  alert: registerValue('alert', FormAlertControl),
  display: registerValue('display', FormDisplayControl),
  hidden: registerValue('hidden', FormHiddenControl),
  // Group controls.
  'tab-group': registerValue('tab-group', FormTabGroupControl, 'Select a visible tab with selectGroup.'),
  'tag-group': registerValue('tag-group', FormTagGroupControl, 'Select a visible tag with selectGroup.'),
  'step-group': registerValue(
    'step-group',
    FormStepGroupControl,
    'Step navigation is handled by the form interface.',
  ),
  // Input controls.
  input: registerValue('input', FormInputControl),
  password: registerValue('password', FormPasswordControl),
  number: registerValue('number', FormNumberControl),
  'number-range': registerValue('number-range', FormNumberRangeControl),
  textarea: registerValue('textarea', FormTextareaControl),
  code: registerValue('code', SourceEditor),
  markdown: registerValue('markdown', SourceEditor),
  tiptap: registerValue('tiptap', SourceEditor),
  richtext: registerValue('richtext', SourceEditor),
  select: registerValue('select', FormSelectControl),
  autocomplete: registerValue(
    'autocomplete',
    FormAutocompleteControl,
    'Local options accept option IDs. Use the selector for remote results.',
  ),
  cascader: registerValue('cascader', FormCascaderControl),
  'tree-select': registerValue(
    'tree-select',
    FormTreeSelectControl,
    'Local options accept node IDs. Use the selector for remote results.',
  ),
  radio: registerValue('radio', FormRadioControl),
  slider: registerValue('slider', FormSliderControl),
  'slider-range': registerValue('slider-range', FormSliderRangeControl),
  switch: registerValue('switch', FormSwitchControl),
  checkbox: registerValue('checkbox', FormCheckboxControl),
  upload: registerValue(
    'upload',
    FormUploadControl,
    'Browser File objects. Upload new files using the upload control.',
  ),
  object: registerValue(
    'object',
    FormObjectControl,
    'Stored object. Use nested draft paths or open its editor.',
  ),
  array: registerValue(
    'array',
    FormArrayControl,
    'Stored array. Use nested draft paths or open an item editor.',
  ),
  tree: registerValue('tree', FormTreeControl, 'Stored tree. Descendant draft paths include children.'),
  'date-picker': registerValue('date-picker', FormDatePickerControl),
  'date-range-picker': registerValue('date-range-picker', FormDateRangePickerControl),
  'datetime-picker': registerValue('datetime-picker', FormDateTimePickerControl),
  'datetime-range-picker': registerValue('datetime-range-picker', FormDateTimeRangePickerControl),
  'time-picker': registerValue('time-picker', FormTimePickerControl),
  'time-range-picker': registerValue('time-range-picker', FormTimeRangePickerControl),
  'color-picker': registerValue('color-picker', FormColorPickerControl),
}

export const builtinFormType = defineAppFormRegistration({
  key: 'builtin',
  controls: builtinFormControls,
})
