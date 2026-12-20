// An explicit selection must never silently fall back to a different account or client.
export function selectWorkspaceItem<T extends {id:string}>(items:T[], requested?:string):T|undefined {
  return requested===undefined ? items[0] : items.find(item=>item.id===requested);
}
