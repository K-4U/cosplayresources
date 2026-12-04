import {config} from 'md-editor-v3'
import Cropper from 'cropperjs'
import 'cropperjs/dist/cropper.css'

/**
 * md-editor-v3 loads Cropper (the "crop and upload" tab of its image dialog) from unpkg.com when an editor opens, which
 * tells that host who is editing. Handing it the bundled library keeps every request on our own origin.
 * Imported by MarkdownEditor.vue only, so it travels with the editor's chunk and not with every page.
 */
config({editorExtensions: {cropper: {instance: Cropper}}})
