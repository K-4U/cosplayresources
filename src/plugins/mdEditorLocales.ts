import {config} from 'md-editor-v3'
import markdownItMark from 'markdown-it-mark'
import {full as markdownItEmoji} from 'markdown-it-emoji'

/**
 * Global md-editor-v3 configuration — called once at app startup (main.ts).
 * Registers custom languages and markdown-it plugins for both editor and preview.
 */
config({
    markdownItConfig(md) {
        md.use(markdownItMark)
        md.use(markdownItEmoji)
    },
    editorConfig: {
        languageUserDefined: {
            'nl-NL': {
                toolbarTips: {
                    bold: 'Vetgedrukt',
                    underline: 'Onderstrepen',
                    italic: 'Cursief',
                    strikeThrough: 'Doorhalen',
                    title: 'Kop',
                    sub: 'Subscript',
                    sup: 'Superscript',
                    quote: 'Citaat',
                    unorderedList: 'Ongeordende lijst',
                    orderedList: 'Geordende lijst',
                    task: 'Takenlijst',
                    codeRow: 'Inline code',
                    code: 'Codeblok',
                    link: 'Link',
                    image: 'Afbeelding',
                    table: 'Tabel',
                    mermaid: 'Mermaid',
                    katex: 'Formule',
                    revoke: 'Ongedaan maken',
                    next: 'Opnieuw',
                    save: 'Opslaan',
                    prettier: 'Opmaak verbeteren',
                    pageFullscreen: 'Paginascherm',
                    fullscreen: 'Volledig scherm',
                    preview: 'Voorbeeld',
                    previewOnly: 'Alleen voorbeeld',
                    htmlPreview: 'HTML-voorbeeld',
                    catalog: 'Inhoudsopgave',
                    github: 'Broncode',
                },
                titleItem: {
                    h1: 'Kop 1',
                    h2: 'Kop 2',
                    h3: 'Kop 3',
                    h4: 'Kop 4',
                    h5: 'Kop 5',
                    h6: 'Kop 6',
                },
                imgTitleItem: {
                    link: 'Afbeeldingslink toevoegen',
                    upload: 'Afbeelding uploaden',
                    clip2upload: 'Bijsnijden en uploaden',
                },
                linkModalTips: {
                    linkTitle: 'Link toevoegen',
                    imageTitle: 'Afbeelding toevoegen',
                    descLabel: 'Omschrijving:',
                    descLabelPlaceHolder: 'Voer omschrijving in...',
                    urlLabel: 'URL:',
                    urlLabelPlaceHolder: 'Voer URL in...',
                    buttonOK: 'OK',
                },
                clipModalTips: {
                    title: 'Afbeelding bijsnijden en uploaden',
                    buttonUpload: 'Uploaden',
                },
                copyCode: {
                    text: 'Code kopiëren',
                    successTips: 'Gekopieerd!',
                    failTips: 'Kopiëren mislukt!',
                },
                mermaid: {
                    flow: 'Stroomdiagram',
                    sequence: 'Sequentiediagram',
                    gantt: 'Gantt-diagram',
                    class: 'Klassediagram',
                    state: 'Toestandsdiagram',
                    pie: 'Cirkeldiagram',
                    relationship: 'Relatiediagram',
                    journey: 'Reisdiagram',
                },
                katex: {
                    inline: 'Inline formule',
                    block: 'Blokformule',
                },
                footer: {
                    markdownTotal: 'Tekentelling',
                    scrollAuto: 'Synchroon scrollen',
                },
            },
        },
    },
})
