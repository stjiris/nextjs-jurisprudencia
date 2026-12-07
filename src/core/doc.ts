//@ts-nocheck
import { JurisprudenciaDocument, JurisprudenciaDocumentStateValues, JurisprudenciaVersion, PartialJurisprudenciaDocument, isJurisprudenciaDocumentDateKey, isJurisprudenciaDocumentExactKey, isJurisprudenciaDocumentGenericKey, isJurisprudenciaDocumentStateKey, isJurisprudenciaDocumentTextKey, calculateUUID, calculateHASH } from "@stjiris/jurisprudencia-document";
import { getElasticSearchClient } from "./elasticsearch";
import { SimpleJurisprudenciaDocument, getSimpleEditorDefaults } from "@/components/decision/simpleEditorDefaults";
import { Client } from "@elastic/elasticsearch";

export const existsDoc = (docId: string) => getElasticSearchClient().then(c => c.exists({ index: JurisprudenciaVersion, id: docId }))

export const getDoc = (docId: string) => getElasticSearchClient().then(c => c.get<JurisprudenciaDocument>({ index: JurisprudenciaVersion, id: docId }))

export async function updateDoc(docId: string, previewDoc: PartialJurisprudenciaDocument): Promise<> {
    const elasticSearchClient: Client = await getElasticSearchClient();

    let doc: PartialJurisprudenciaDocument = {};
    const keysToDelete: string[] = [];
    for (let key in previewDoc) {
        const value = previewDoc[key];
        if (!value) {
            if (value === "") {
                keysToDelete.push(key); updateDoc
            }
            continue;
        }

        if (isJurisprudenciaDocumentExactKey(key) && typeof value === "string")
            doc[key] = value;
        else if (isJurisprudenciaDocumentGenericKey(key) && value?.Index && value?.Original && value?.Show)
            doc[key] = value;
        else if (isJurisprudenciaDocumentDateKey(key) && typeof value === "string" && value.match(/^\d{2}\/\d{2}\/\d{4}$/))
            doc[key] = value;
        else if (isJurisprudenciaDocumentTextKey(key) && typeof value === "string")
            doc[key] = value;
        else if (isJurisprudenciaDocumentStateKey(key) && typeof value === "string" && JurisprudenciaDocumentStateValues.includes(value))
            doc[key] = value;
        else if (key === "manual" && typeof value === "boolean")
            (doc as any).manual = value;
        else if (key === "hasImages" && typeof value === "boolean")
            (doc as any).hasImages = value;
        else if (key === "imageHashes" && Array.isArray(value))
            (doc as any).imageHashes = value;

    }

    if (keysToDelete.length === 0) {
        return elasticSearchClient.update<JurisprudenciaDocument, PartialJurisprudenciaDocument>({
            index: JurisprudenciaVersion,
            id: docId,
            doc,
            refresh: "wait_for"
        });
    }

    const scriptLines = keysToDelete.map(k => `ctx._source.remove("${k}");`).join(" ");

    return elasticSearchClient.update<JurisprudenciaDocument>({
        index: JurisprudenciaVersion,
        id: docId,
        body: {
            script: scriptLines,
            upsert: doc
        },
        refresh: "wait_for"
    });
}

export const createDoc = (newdoc: PartialJurisprudenciaDocument) => getElasticSearchClient().then(c => {
    let doc: PartialJurisprudenciaDocument = {};
    let CONTENT = []
    for (let key in newdoc) {
        if (!newdoc[key]) continue;
        if (isJurisprudenciaDocumentExactKey(key) && typeof newdoc[key] === "string") {
            doc[key] = newdoc[key];
            CONTENT.push(newdoc[key])
            continue;
        }
        if (isJurisprudenciaDocumentGenericKey(key) && typeof newdoc[key] === "object" && newdoc[key]?.Index.every(v => typeof v === "string") && newdoc[key]?.Original.every(v => typeof v === "string") && newdoc[key]?.Show.every(v => typeof v === "string")) {
            doc[key] = newdoc[key];
            CONTENT.push(...newdoc[key].Show)
            CONTENT.push(...newdoc[key].Original)
            CONTENT.push(...newdoc[key].Index)
            continue;
        }
        if (isJurisprudenciaDocumentDateKey(key) && typeof newdoc[key] === "string" && newdoc[key].match(/^\d{2}\/\d{2}\/\d{4}$/)) {
            doc[key] = newdoc[key];
            CONTENT.push(newdoc[key])
            continue;
        }
        if (isJurisprudenciaDocumentTextKey(key) && typeof newdoc[key] === "string") {
            doc[key] = newdoc[key];
            CONTENT.push(newdoc[key])
            continue;
        }
        if (isJurisprudenciaDocumentStateKey(key) && typeof newdoc[key] === "string" && JurisprudenciaDocumentStateValues.includes(newdoc[key])) {
            doc[key] = newdoc[key];
            continue;
        }
    }
    doc.Fonte = doc.Fonte || "STJ (Manual)"
    doc.CONTENT = CONTENT
    doc.Original = {
        "Sem Original": "Documento criado nesta aplicação"
    }
    if ((newdoc as any).hasImages) (doc as any).hasImages = (newdoc as any).hasImages;
    if ((newdoc as any).imageHashes) (doc as any).imageHashes = (newdoc as any).imageHashes;
    (doc as any).manual = typeof (newdoc as any).manual === "boolean" ? (newdoc as any).manual : (doc.Fonte === "STJ (Manual)");
    doc.HASH = calculateHASH(doc);
    doc.UUID = calculateUUID(doc.HASH)
    doc.STATE = doc.STATE || "preparação"

    return c.index<JurisprudenciaDocument>({ index: JurisprudenciaVersion, document: doc as JurisprudenciaDocument, refresh: "wait_for" });
})

export const createSimpleDoc = (newdoc: SimpleJurisprudenciaDocument) => {
    let doc: PartialJurisprudenciaDocument = {};
    let defaultValues = getSimpleEditorDefaults(newdoc);
    for (let key in defaultValues) {
        if (!newdoc[key]) {
            newdoc[key] = defaultValues[key]
        }
    }
    for (let key in newdoc) {
        if (!newdoc[key]) continue;
        let trimmed = newdoc[key].trim();
        if (isJurisprudenciaDocumentExactKey(key)) {
            doc[key] = trimmed;
            continue;
        }
        if (isJurisprudenciaDocumentGenericKey(key)) {
            let value = trimmed.split("\n").map(v => v.trim()).filter(v => v.length > 0);
            doc[key] = {
                Index: value,
                Original: value,
                Show: value
            }
            continue;
        }
        if (isJurisprudenciaDocumentDateKey(key) && trimmed.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
            doc[key] = trimmed;
            continue;
        }
        if (isJurisprudenciaDocumentTextKey(key)) {
            doc[key] = trimmed;
            continue;
        }
        if (isJurisprudenciaDocumentStateKey(key) && JurisprudenciaDocumentStateValues.includes(trimmed)) {
            doc[key] = trimmed;
            continue;
        }
    }
    return createDoc(doc)
}

export const deleteDoc = (docId: string) => getElasticSearchClient().then(c => c.delete({ index: JurisprudenciaVersion, id: docId, refresh: "wait_for" }))
