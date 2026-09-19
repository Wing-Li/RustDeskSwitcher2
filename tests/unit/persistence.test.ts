import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { createDefaultData } from "../../src/types";
import { useAppData } from "../../src/lib/useAppData";
import { loadData, saveData } from "../../src/lib/bridge";
vi.mock("../../src/lib/bridge", () => ({ loadData: vi.fn(), saveData: vi.fn() }));
beforeEach(() => {
  vi.mocked(loadData).mockResolvedValue(createDefaultData());
  vi.mocked(saveData).mockReset().mockResolvedValue();
});

it("连续提交使用最新保存状态，失败不会覆盖原状态或堵塞后续提交", async () => {
  const { result } = renderHook(useAppData);
  await waitFor(() => expect(result.current.data).not.toBeNull());
  await act(async () => {
    await Promise.all([
      result.current.commit((previous) => ({ ...previous, rustdeskPath: "new-path" })),
      result.current.commit((previous) => ({
        ...previous,
        servers: previous.servers.map((s) => ({ ...s, name: "更新名称" })),
      })),
    ]);
  });
  expect(result.current.data?.rustdeskPath).toBe("new-path");
  expect(result.current.data?.servers[0].name).toBe("更新名称");
  vi.mocked(saveData).mockRejectedValueOnce(new Error("磁盘已满"));
  await act(async () => {
    await expect(result.current.commit((d) => ({ ...d, rustdeskPath: "bad" }))).rejects.toThrow(
      "磁盘已满",
    );
  });
  expect(result.current.data?.rustdeskPath).toBe("new-path");
  await act(async () => {
    await result.current.commit((d) => ({ ...d, rustdeskPath: "recovered" }));
  });
  expect(result.current.data?.rustdeskPath).toBe("recovered");
  expect(result.current.saving).toBe(false);
});

it("损坏的配置加载失败时不自动写入默认数据", async () => {
  vi.mocked(loadData).mockRejectedValueOnce(new Error("配置损坏"));
  const { result } = renderHook(useAppData);
  await waitFor(() => expect(result.current.loadError).toContain("配置损坏"));
  expect(result.current.data).toBeNull();
  expect(saveData).not.toHaveBeenCalled();
});
