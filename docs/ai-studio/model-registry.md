# Model registry
Each model: id, name, task, crop, architecture, version, dataset+version, experiment, metrics, checkpoint (private storage, never public URL), licence, model card, limitations, approval status, creator/date. Lifecycle experimental->evaluated->awaiting approval->approved->staging->production->archived. Never silently replace production; deployment changes audited and reversible.
