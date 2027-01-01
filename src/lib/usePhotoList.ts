import { useEffect, useState } from "react";

import { photoLoader, type PhotoListSets } from "./photos";

let cachedPhotoList: PhotoListSets | null = null;
let cachedPhotoListReady = false;

/**
 * Loads `/photos/list.json` once and reports both the resolved sets and
 * whether the lookup has settled (including 404 when no photo collection exists).
 */
export function usePhotoListState(): {
  photoList: PhotoListSets | null;
  ready: boolean;
} {
  const [state, setState] = useState<{
    photoList: PhotoListSets | null;
    ready: boolean;
  }>(() => ({
    photoList: cachedPhotoList,
    ready: cachedPhotoListReady,
  }));

  useEffect(() => {
    let active = true;
    void photoLoader.loadList().then((loaded) => {
      cachedPhotoList = loaded;
      cachedPhotoListReady = true;
      if (active) setState({ photoList: loaded, ready: true });
    });
    return () => {
      active = false;
    };
  }, []);

  return state;
}

/**
 * Loads `/photos/list.json` once and shares the resolved sets across views
 * so inscription lists can show thumbnails and filter without loading shards.
 */
export function usePhotoList(): PhotoListSets | null {
  return usePhotoListState().photoList;
}
